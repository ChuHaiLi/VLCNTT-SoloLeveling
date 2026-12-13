import test from "node:test";
import assert from "node:assert/strict";
import { createThingSpeakLogger, sampleFields } from "./thingspeak.mjs";

const quiet = { warn() {} };
const reading = {
    deviceId: "khay-01", bootId: 1, seq: 1, sensorOk: true, alarmOn: true, angleDeg: 16.04,
    thresholdOn: 15, thresholdOff: 12, monitoringEnabled: true, modeLedOn: true, lastCommandId: 0, alertsEnabled: true,
};

function fakeFetch(answers)
{
    const calls = [];
    const fetchImpl = async (url, options) =>
    {
        calls.push({ url, body: Object.fromEntries(new URLSearchParams(options.body.toString())) });
        const answer = answers.length > 1 ? answers.shift() : answers[0];
        return { ok: answer !== "429", status: answer === "429" ? 429 : 200, text: async () => answer };
    };
    return { calls, fetchImpl };
}

test("thingspeak: sample fields map the telemetry, paused samples drop angle and sensor", () =>
{
    assert.deepEqual(sampleFields(reading), { field1: 16, field2: 1, field3: 1, field4: 1, field5: 15, field6: 12, field7: 1 });
    const paused = sampleFields({ ...reading, monitoringEnabled: false, angleDeg: null, alarmOn: false });
    assert.equal(paused.field1, undefined);
    assert.equal(paused.field3, undefined);
    assert.equal(paused.field4, 0);
});

test("thingspeak: samples respect the interval and skip stale data", async () =>
{
    const { calls, fetchImpl } = fakeFetch(["12"]);
    const logger = createThingSpeakLogger({ sampleKey: "S", fetchImpl, sampleIntervalMs: 20000, log: quiet });
    await logger.tick(0, null);
    assert.equal(calls.length, 0);
    await logger.tick(1000, reading);
    await logger.tick(20999, reading);
    assert.equal(calls.length, 1);
    await logger.tick(21000, reading);
    assert.equal(calls.length, 2);
    assert.equal(calls[0].body.api_key, "S");
    assert.equal(calls[0].body.field1, "16");
    assert.equal(calls[0].body.created_at, new Date(1000).toISOString());
    assert.equal(logger.status().samples.sent, 2);
});

test("thingspeak: events are queued, spaced and retried after a rejected write", async () =>
{
    const { calls, fetchImpl } = fakeFetch(["0", "5", "6"]);
    const logger = createThingSpeakLogger({ eventKey: "E", fetchImpl, writeGapMs: 16000, log: quiet });
    logger.event({ code: 1, type: "ALARM_ON", at: 100, angleDeg: 16.04, message: "Khay nghiêng" });
    logger.event({ code: 2, type: "ALARM_OFF", at: 200, angleDeg: null, message: "Hết cảnh báo" });
    await logger.tick(1000, reading);
    assert.equal(calls.length, 1);
    assert.match(logger.status().events.lastError, /từ chối/);
    assert.equal(logger.status().events.queued, 2);
    await logger.tick(5000, reading);
    assert.equal(calls.length, 1);
    await logger.tick(17000, reading);
    await logger.tick(33000, reading);
    assert.equal(calls.length, 3);
    assert.equal(calls[1].body.field1, "1");
    assert.equal(calls[1].body.field2, "16");
    assert.equal(calls[1].body.status, "ALARM_ON: Khay nghiêng");
    assert.equal(calls[1].body.created_at, new Date(100).toISOString());
    assert.equal(calls[2].body.field2, undefined);
    assert.equal(logger.status().events.queued, 0);
    assert.equal(logger.status().events.lastError, null);
});

test("thingspeak: an event is dropped after the last attempt and nothing is sent without keys", async () =>
{
    const { calls, fetchImpl } = fakeFetch(["429"]);
    const logger = createThingSpeakLogger({ eventKey: "E", fetchImpl, writeGapMs: 1, maxAttempts: 2, log: quiet });
    logger.event({ code: 3, type: "SENSOR_FAULT", at: 0, angleDeg: null, message: "Lỗi" });
    await logger.tick(10, reading);
    await logger.tick(20, reading);
    await logger.tick(30, reading);
    assert.equal(calls.length, 2);
    assert.equal(logger.status().events.queued, 0);
    assert.equal(logger.status().events.lastError, "HTTP 429");

    const off = fakeFetch(["1"]);
    const disabled = createThingSpeakLogger({ fetchImpl: off.fetchImpl, log: quiet });
    disabled.event({ code: 1, type: "ALARM_ON", at: 0, angleDeg: 20, message: "x" });
    await disabled.tick(100000, reading);
    assert.equal(off.calls.length, 0);
    assert.equal(disabled.status().samples.enabled, false);
});

test("thingspeak: both channels share one write slot, events go first", async () =>
{
    const { calls, fetchImpl } = fakeFetch(["1"]);
    const logger = createThingSpeakLogger({ sampleKey: "S", eventKey: "E", fetchImpl, sampleIntervalMs: 20000, writeGapMs: 16000, log: quiet });
    logger.event({ code: 6, type: "MONITORING_RESUMED", at: 0, angleDeg: null, message: "Bắt đầu" });
    await logger.tick(0, reading);
    assert.deepEqual(calls.map((call) => call.body.api_key), ["E"]);
    await logger.tick(15999, reading);
    assert.equal(calls.length, 1);
    await logger.tick(16000, reading);
    logger.event({ code: 5, type: "MONITORING_PAUSED", at: 20000, angleDeg: null, message: "Dừng" });
    await logger.tick(32000, reading);
    await logger.tick(48000, reading);
    assert.deepEqual(calls.map((call) => call.body.api_key), ["E", "S", "E", "S"]);
});