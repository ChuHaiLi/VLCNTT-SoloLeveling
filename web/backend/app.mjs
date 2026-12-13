import express from "express";
import { existsSync } from "node:fs";
import { createHash, timingSafeEqual } from "node:crypto";
import { calculateStatus, STALE_MS, validAlertSettings } from "./state.mjs";

function sameSecret(given, expected)
{
    const digest = (text) => createHash("sha256").update(String(text)).digest();
    return timingSafeEqual(digest(given), digest(expected));
}

// HTTP Basic Auth for the whole site once WEB_PASSWORD is set. Needed because the
// Internet tunnel makes the control buttons reachable by anyone holding the link.
export function basicAuth(user, password)
{
    return (request, response, next) =>
    {
        const header = request.get("authorization") || "";
        const [scheme, encoded] = header.split(" ");
        if (scheme === "Basic" && encoded)
        {
            const decoded = Buffer.from(encoded, "base64").toString("utf8");
            const split = decoded.indexOf(":");
            if (split >= 0 && sameSecret(decoded.slice(0, split), user) & sameSecret(decoded.slice(split + 1), password))
            {
                next();
                return;
            }
        }
        response.set("WWW-Authenticate", 'Basic realm="Tilt tray", charset="UTF-8"');
        response.status(401).json({ error: "Cần đăng nhập." });
    };
}

export function createApp({ getState, setMonitoring, setAlertSettings, getExtras = () => ({}), getHistory = null, webUser = "admin", webPassword = "", staticDir = null })
{
    const app = express();
    app.disable("x-powered-by");
    if (webPassword)
    {
        app.use(basicAuth(webUser, webPassword));
    }
    if (staticDir && existsSync(staticDir))
    {
        app.use(express.static(staticDir, { index: "index.html" }));
    }

    app.get("/api/status", (_request, response) =>
    {
        const { latest, lastReceivedAt, brokerConnected } = getState();
        const now = Date.now();
        const status = calculateStatus(latest, lastReceivedAt, now, STALE_MS);
        response.set("Cache-Control", "no-store");
        response.json({
            status,
            brokerConnected,
            lastReceivedAt: lastReceivedAt ? new Date(lastReceivedAt).toISOString() : null,
            ageMs: lastReceivedAt ? now - lastReceivedAt : null,
            thresholds: latest ? { on: latest.thresholdOn, off: latest.thresholdOff } : { on: 15, off: 12 },
            reading: status === "stale" ? null : latest,
            ...getExtras(),
        });
    });

    app.get("/api/history", async (_request, response) =>
    {
        response.set("Cache-Control", "no-store");
        if (!getHistory)
        {
            response.json({ enabled: false, fetchedAt: null, samples: [], events: [], errors: [] });
            return;
        }
        try
        {
            response.json(await getHistory());
        }
        catch (error)
        {
            response.status(502).json({ error: `Không đọc được lịch sử từ cloud: ${error.message}` });
        }
    });

    app.get("/api/health", (_request, response) =>
    {
        response.json({ service: "tilt-tray-backend", ok: true, brokerConnected: getState().brokerConnected });
    });

    app.post("/api/monitoring", express.json({ limit: "1kb" }), async (request, response) =>
    {
        const body = request.body;
        if (!body || Array.isArray(body) || typeof body.enabled !== "boolean" || Object.keys(body).length !== 1)
        {
            response.status(400).json({ error: "Gửi JSON chỉ gồm enabled: true hoặc false." });
            return;
        }
        response.set("Cache-Control", "no-store");
        try
        {
            response.json(await setMonitoring(body.enabled));
        }
        catch (error)
        {
            response.status(error.statusCode || 500).json({ error: error.message });
        }
    });

    app.post("/api/alert-settings", express.json({ limit: "1kb" }), async (request, response) =>
    {
        const body = request.body;
        if (!validAlertSettings(body) || Object.keys(body).length !== 3)
        {
            response.status(400).json({ error: "Chọn chế độ cảnh báo và nhập hai ngưỡng hợp lệ từ 0° đến 90°." });
            return;
        }
        response.set("Cache-Control", "no-store");
        try
        {
            response.json(await setAlertSettings(body));
        }
        catch (error)
        {
            response.status(error.statusCode || 500).json({ error: error.message });
        }
    });

    app.use((error, _request, response, _next) =>
    {
        response.status(error.status === 413 ? 413 : 400).json({ error: "JSON không hợp lệ hoặc vượt giới hạn 1 KB." });
    });

    return app;
}
