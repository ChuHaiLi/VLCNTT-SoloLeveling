import test from "node:test";
import assert from "node:assert/strict";
import { createCloudHistory, parseEvents, parseSamples } from "./history.mjs";

const quiet = { warn() {} };

test("history: ThingSpeak feeds are parsed, empty fields become null, events newest first", () =>
{
    const samples = parseSamples([
        { created_at: "2026-12-13T04:00:00Z", field1: "16.2", field2: "1", field3: "1", field4: "1", field5: "15", field6: "12", field7: "1" },
        { created_at: "2026-12-13T04:00:20Z", field1: null, field2: "0", field3: null, field4: "0", field5: "15", field6: "12", field7: "1" },
        { created_at: "bad", field1: "1" },
    ]);
    assert.equal(samples.length, 2);
    assert.deepEqual(samples[0], {
        at: "2026-12-13T04:00:00Z", angleDeg: 16.2, alarmOn: true, sensorOk: true, monitoring: true,
        thresholdOn: 15, thresholdOff: 12, alertsEnabled: true,
    });
    assert.equal(samples[1].angleDeg, null);
    assert.equal(samples[1].sensorOk, null);
    assert.equal(samples[1].monitoring, false);

    const events = parseEvents([
        { created_at: "2026-12-13T04:00:00Z", field1: "1", field2: "16.2", status: "ALARM_ON: Khay nghiêng 16,2°: vượt ngưỡng" },
        { created_at: "2026-12-13T04:01:00Z", field1: "5", field2: null, status: "MONITORING_PAUSED: Tạm dừng giám sát" },
    ]);
    assert.equal(events[0].type, "MONITORING_PAUSED");
    assert.equal(events[1].message, "Khay nghiêng 16,2°: vượt ngưỡng");
    assert.equal(events[1].angleDeg, 16.2);
});

test("history: reads both channels with read keys, caches, and reports errors per channel", async () =>
{
    const urls = [];
    const fetchImpl = async (url) =>
    {
        urls.push(url);
        if (url.includes("/channels/222/"))
        {
            return { ok: true, status: 200, json: async () => -1 };
        }
        return { ok: true, status: 200, json: async () => ({ feeds: [{ created_at: "2026-12-13T04:00:00Z", field1: "3.5" }] }) };
    };
    const history = createCloudHistory({
        sampleChannelId: "111", sampleReadKey: "R1", eventChannelId: "222", eventReadKey: "R2",
        fetchImpl, cacheMs: 20000, log: quiet,
    });
    const [first, second] = await Promise.all([history.get(0), history.get(0)]);
    assert.equal(first, second);
    assert.equal(urls.length, 2);
    assert.match(urls.find((url) => url.includes("/111/")), /results=180&api_key=R1/);
    assert.match(urls.find((url) => url.includes("/222/")), /status=true&api_key=R2/);
    assert.equal(first.samples[0].angleDeg, 3.5);
    assert.deepEqual(first.errors, ["Sự kiện: Sai channel ID hoặc read key"]);
    await history.get(19999);
    assert.equal(urls.length, 2);
    await history.get(20000);
    assert.equal(urls.length, 4);
});

test("history: disabled without channel IDs", async () =>
{
    const history = createCloudHistory({ fetchImpl: async () => { throw new Error("must not fetch"); } });
    const result = await history.get();
    assert.equal(result.enabled, false);
    assert.deepEqual(result.samples, []);
});
