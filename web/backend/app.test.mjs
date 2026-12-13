import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createApp } from "./app.mjs";

test("API exposes paused state and validates control requests", async (context) =>
{
    const calls = [];
    const state = {
        brokerConnected: true,
        lastReceivedAt: Date.now(),
        latest: {
            deviceId: "khay-01-WOKWI", bootId: 1, seq: 2,
            sensorOk: true, alarmOn: false, angleDeg: null, thresholdOn: 15, thresholdOff: 12,
            monitoringEnabled: false, modeLedOn: false, lastCommandId: 9,
        },
    };
    const app = createApp({
        getState: () => state,
        setMonitoring: async (enabled) =>
        {
            calls.push(enabled);
            return { confirmed: true, monitoringEnabled: enabled, modeLedOn: enabled };
        },
    });
    const server = app.listen(0, "127.0.0.1");
    context.after(() => server.close());
    await once(server, "listening");
    const url = `http://127.0.0.1:${server.address().port}`;
    const status = await fetch(`${url}/api/status`);
    assert.equal(status.headers.get("cache-control"), "no-store");
    const packet = await status.json();
    assert.equal(packet.status, "paused");
    assert.equal(packet.reading.angleDeg, null);
    assert.equal(packet.reading.modeLedOn, false);

    for (const body of [{ enabled: "false" }, {}, { enabled: true, angleDeg: 0 }, []])
    {
        const response = await fetch(`${url}/api/monitoring`, {
            method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
        });
        assert.equal(response.status, 400);
    }
    assert.equal(calls.length, 0);
    const response = await fetch(`${url}/api/monitoring`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ enabled: true }),
    });
    assert.equal(response.status, 200);
    assert.equal((await response.json()).confirmed, true);
    assert.deepEqual(calls, [true]);
    state.lastReceivedAt = Date.now() - 5001;
    const stale = await (await fetch(`${url}/api/status`)).json();
    assert.equal(stale.status, "stale");
    assert.equal(stale.reading, null);
});

test("API requires the web password when set and serves cloud history", async (context) =>
{
    const app = createApp({
        getState: () => ({ brokerConnected: false, lastReceivedAt: 0, latest: null }),
        setMonitoring: async () => ({}),
        getExtras: () => ({ events: [{ type: "DEVICE_ONLINE" }] }),
        getHistory: async () => ({ enabled: true, samples: [{ at: "2026-12-13T04:00:00Z", angleDeg: 3 }], events: [], errors: [] }),
        webUser: "admin",
        webPassword: "bí-mật",
    });
    const server = app.listen(0, "127.0.0.1");
    context.after(() => server.close());
    await once(server, "listening");
    const url = `http://127.0.0.1:${server.address().port}`;
    const basic = (user, password) => ({ Authorization: `Basic ${Buffer.from(`${user}:${password}`).toString("base64")}` });

    const anonymous = await fetch(`${url}/api/status`);
    assert.equal(anonymous.status, 401);
    assert.match(anonymous.headers.get("www-authenticate"), /^Basic /);
    assert.equal((await fetch(`${url}/api/status`, { headers: basic("admin", "sai") })).status, 401);
    assert.equal((await fetch(`${url}/api/status`, { headers: basic("khach", "bí-mật") })).status, 401);
    const blocked = await fetch(`${url}/api/monitoring`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ enabled: true }),
    });
    assert.equal(blocked.status, 401);

    const status = await (await fetch(`${url}/api/status`, { headers: basic("admin", "bí-mật") })).json();
    assert.equal(status.status, "stale");
    assert.equal(status.events[0].type, "DEVICE_ONLINE");
    const history = await fetch(`${url}/api/history`, { headers: basic("admin", "bí-mật") });
    assert.equal(history.status, 200);
    assert.equal((await history.json()).samples[0].angleDeg, 3);
});

test("API history reports cloud read failures and stays off without a reader", async (context) =>
{
    const failing = createApp({ getState: () => ({}), setMonitoring: async () => ({}), getHistory: async () => { throw new Error("mất mạng"); } });
    const plain = createApp({ getState: () => ({}), setMonitoring: async () => ({}) });
    const servers = [failing.listen(0, "127.0.0.1"), plain.listen(0, "127.0.0.1")];
    context.after(() => servers.forEach((server) => server.close()));
    await Promise.all(servers.map((server) => once(server, "listening")));
    const [bad, off] = servers.map((server) => `http://127.0.0.1:${server.address().port}/api/history`);
    const failed = await fetch(bad);
    assert.equal(failed.status, 502);
    assert.match((await failed.json()).error, /mất mạng/);
    assert.equal((await (await fetch(off)).json()).enabled, false);
});
