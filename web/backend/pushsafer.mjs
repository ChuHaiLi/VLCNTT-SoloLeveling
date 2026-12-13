// Phone notifications through Pushsafer for emergency events only.
// Each Pushsafer call uses one paid/trial credit, so every event type has a cooldown.

export const PUSHSAFER_URL = "https://www.pushsafer.com/api";

// Only these events reach the phone. Everything else goes to the cloud log and web history.
export const NOTIFY = Object.freeze({
    ALARM_ON: { title: "Khay nghiêng vượt ngưỡng", priority: 2, icon: 1, color: "#C62828" },
    SENSOR_FAULT: { title: "Lỗi cảm biến khay", priority: 1, icon: 1, color: "#E65100" },
    DEVICE_OFFLINE: { title: "Mất kết nối thiết bị khay", priority: 1, icon: 1, color: "#E65100" },
});

export function createPushsaferNotifier({
    privateKey = "",
    device = "a",
    publicUrl = "",
    fetchImpl = globalThis.fetch,
    url = PUSHSAFER_URL,
    cooldownMs = 60000,
    log = console,
} = {})
{
    const lastByType = new Map();
    const state = { lastSentAt: null, lastError: null, sent: 0, skipped: 0, available: null };

    async function notify(event, now = Date.now())
    {
        const kind = NOTIFY[event.type];
        if (!privateKey || !kind)
        {
            return false;
        }
        const last = lastByType.get(event.type);
        if (last !== undefined && now - last < cooldownMs)
        {
            state.skipped += 1;
            return false;
        }
        // Start the cooldown on the attempt, so a failing network cannot burn credits in a loop.
        lastByType.set(event.type, now);
        const time = new Date(event.at).toLocaleTimeString("vi-VN", { hour12: false });
        const body = new URLSearchParams({
            k: privateKey,
            d: device,
            t: kind.title,
            m: `${event.message}\nThiết bị: ${event.deviceId ?? "không rõ"}\nLúc: ${time}`,
            pr: String(kind.priority),
            i: String(kind.icon),
            c: kind.color,
        });
        if (publicUrl)
        {
            body.set("u", publicUrl);
            body.set("ut", "Mở trang giám sát");
        }
        try
        {
            const response = await fetchImpl(url, {
                method: "POST",
                headers: { "Content-Type": "application/x-www-form-urlencoded" },
                body,
                signal: AbortSignal.timeout(8000),
            });
            const result = await response.json().catch(() => ({}));
            if (!response.ok || Number(result.status) !== 1)
            {
                throw new Error(typeof result.error === "string" ? result.error : `HTTP ${response.status}`);
            }
            state.lastSentAt = now;
            state.lastError = null;
            state.sent += 1;
            if (typeof result.available === "number" || typeof result.available === "string")
            {
                state.available = Number(result.available);
            }
            return true;
        }
        catch (error)
        {
            state.lastError = error.name === "TimeoutError" ? "Hết thời gian chờ Pushsafer" : error.message;
            log.warn(`Pushsafer: ${state.lastError}`);
            return false;
        }
    }

    function status()
    {
        return { enabled: Boolean(privateKey), ...state };
    }

    return { notify, status };
}
