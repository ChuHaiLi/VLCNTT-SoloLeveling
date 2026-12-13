import test from "node:test";
import assert from "node:assert/strict";
import { createPushsaferNotifier } from "./pushsafer.mjs";

const quiet = { warn() {} };

function fakeFetch(result)
{
    const calls = [];
    const fetchImpl = async (url, options) =>
    {
        calls.push({ url, body: Object.fromEntries(new URLSearchParams(options.body.toString())) });
        return { ok: true, status: 200, json: async () => result };
    };
    return { calls, fetchImpl };
}

const alarm = (at) => ({ type: "ALARM_ON", at, deviceId: "khay-01", message: "Khay nghiêng 16,2°, vượt ngưỡng bật 15°" });

test("pushsafer: only emergency events are sent, with a cooldown per type", async () =>
{
    const { calls, fetchImpl } = fakeFetch({ status: 1, success: "message transmitted" });
    const notifier = createPushsaferNotifier({ privateKey: "K", fetchImpl, cooldownMs: 60000, publicUrl: "https://x.trycloudflare.com", log: quiet });
    assert.equal(await notifier.notify({ type: "ALARM_OFF", at: 0, message: "Hết" }, 0), false);
    assert.equal(await notifier.notify({ type: "MONITORING_PAUSED", at: 0, message: "Dừng" }, 0), false);
    assert.equal(await notifier.notify(alarm(1000), 1000), true);
    assert.equal(await notifier.notify(alarm(30000), 30000), false);
    assert.equal(await notifier.notify({ type: "SENSOR_FAULT", at: 30000, message: "Lỗi" }, 30000), true);
    assert.equal(await notifier.notify(alarm(61000), 61000), true);
    assert.equal(calls.length, 3);
    assert.equal(calls[0].body.k, "K");
    assert.equal(calls[0].body.d, "a");
    assert.equal(calls[0].body.pr, "2");
    assert.equal(calls[0].body.u, "https://x.trycloudflare.com");
    assert.match(calls[0].body.m, /16,2°[\s\S]*khay-01/);
    const status = notifier.status();
    assert.equal(status.sent, 3);
    assert.equal(status.skipped, 1);
    assert.equal("privateKey" in status, false);
});

test("pushsafer: API errors are reported and still start the cooldown", async () =>
{
    const { calls, fetchImpl } = fakeFetch({ status: 0, error: "invalid key" });
    const notifier = createPushsaferNotifier({ privateKey: "bad", fetchImpl, log: quiet });
    assert.equal(await notifier.notify(alarm(0), 0), false);
    assert.equal(notifier.status().lastError, "invalid key");
    assert.equal(await notifier.notify(alarm(1000), 1000), false);
    assert.equal(calls.length, 1);
});

test("pushsafer: disabled without a private key", async () =>
{
    const { calls, fetchImpl } = fakeFetch({ status: 1 });
    const notifier = createPushsaferNotifier({ fetchImpl, log: quiet });
    assert.equal(await notifier.notify(alarm(0), 0), false);
    assert.equal(calls.length, 0);
    assert.equal(notifier.status().enabled, false);
});
