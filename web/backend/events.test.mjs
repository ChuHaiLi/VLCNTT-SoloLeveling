import test from "node:test";
import assert from "node:assert/strict";
import { createEventMonitor, EVENTS } from "./events.mjs";

const base = {
    deviceId: "khay-01", bootId: 7, seq: 1, sensorOk: true, alarmOn: false, angleDeg: 0,
    thresholdOn: 15, thresholdOff: 12, monitoringEnabled: true, modeLedOn: true, lastCommandId: 0, alertsEnabled: true,
};
const reading = (patch) => ({ ...base, ...patch });
const types = (events) => events.map((event) => event.type);

test("events: online, alarm on/off follow the hysteresis chain 0 -> 16 -> 14 -> 11", () =>
{
    const monitor = createEventMonitor();
    assert.deepEqual(types(monitor.observe(reading({ angleDeg: 0 }), 0)), ["DEVICE_ONLINE"]);
    const on = monitor.observe(reading({ angleDeg: 16.04, alarmOn: true }), 500);
    assert.deepEqual(types(on), ["ALARM_ON"]);
    assert.equal(on[0].code, EVENTS.ALARM_ON);
    assert.equal(on[0].angleDeg, 16.04);
    assert.equal(on[0].message, "Bật cảnh báo nghiêng: góc 16° (ngưỡng bật 15°)");
    assert.deepEqual(monitor.observe(reading({ angleDeg: 14, alarmOn: true }), 1000), []);
    assert.deepEqual(types(monitor.observe(reading({ angleDeg: 11 }), 1500)), ["ALARM_OFF"]);
    assert.deepEqual(types(monitor.recent()), ["ALARM_OFF", "ALARM_ON", "DEVICE_ONLINE"]);
});

test("events: first packet already in alarm or fault is reported", () =>
{
    const monitor = createEventMonitor();
    assert.deepEqual(types(monitor.observe(reading({ angleDeg: 20, alarmOn: true }), 0)), ["DEVICE_ONLINE", "ALARM_ON"]);
    const other = createEventMonitor();
    assert.deepEqual(types(other.observe(reading({ sensorOk: false, angleDeg: null }), 0)), ["DEVICE_ONLINE", "SENSOR_FAULT"]);
});

test("events: sensor fault and recovery, pause hides fault without a fake recovery", () =>
{
    const monitor = createEventMonitor();
    monitor.observe(reading(), 0);
    assert.deepEqual(types(monitor.observe(reading({ sensorOk: false, angleDeg: null }), 1)), ["SENSOR_FAULT"]);
    assert.deepEqual(monitor.observe(reading({ sensorOk: false, angleDeg: null }), 2), []);
    const paused = reading({ monitoringEnabled: false, modeLedOn: false, angleDeg: null });
    assert.deepEqual(types(monitor.observe(paused, 3)), ["MONITORING_PAUSED"]);
    assert.deepEqual(types(monitor.observe(reading({ sensorOk: false, angleDeg: null }), 4)), ["MONITORING_RESUMED", "SENSOR_FAULT"]);
    assert.deepEqual(types(monitor.observe(reading(), 5)), ["SENSOR_OK"]);
});

test("events: pausing during an alarm ends the alarm", () =>
{
    const monitor = createEventMonitor();
    monitor.observe(reading({ angleDeg: 20, alarmOn: true }), 0);
    const events = monitor.observe(reading({ monitoringEnabled: false, modeLedOn: false, angleDeg: null, alarmOn: false }), 1);
    assert.deepEqual(types(events), ["MONITORING_PAUSED", "ALARM_OFF"]);
    assert.equal(events[1].message, "Hết cảnh báo nghiêng");
});

test("events: settings change and reboot", () =>
{
    const monitor = createEventMonitor();
    monitor.observe(reading(), 0);
    const changed = monitor.observe(reading({ thresholdOn: 20, thresholdOff: 10, alertsEnabled: false }), 1);
    assert.deepEqual(types(changed), ["SETTINGS_CHANGED"]);
    assert.match(changed[0].message, /Chỉ gửi góc.*20°.*10°/);
    assert.deepEqual(types(monitor.observe(reading({ thresholdOn: 20, thresholdOff: 10, alertsEnabled: false, bootId: 8 }), 2)), ["DEVICE_REBOOT"]);
});

test("events: offline fires once after the limit and online follows the next packet", () =>
{
    const monitor = createEventMonitor({ offlineMs: 30000 });
    assert.deepEqual(monitor.check(999999), []);
    monitor.observe(reading({ angleDeg: 3 }), 1000);
    assert.deepEqual(monitor.check(31000), []);
    const offline = monitor.check(31001);
    assert.deepEqual(types(offline), ["DEVICE_OFFLINE"]);
    assert.equal(offline[0].angleDeg, null);
    assert.equal(offline[0].deviceId, "khay-01");
    assert.deepEqual(monitor.check(60000), []);
    assert.deepEqual(types(monitor.observe(reading(), 61000)), ["DEVICE_ONLINE"]);
    assert.match(monitor.recent()[0].message, /trở lại/);
});

test("events: history keeps only the newest entries", () =>
{
    const monitor = createEventMonitor({ historySize: 3 });
    monitor.observe(reading(), 0);
    for (let i = 1; i <= 4; i += 1)
    {
        monitor.observe(reading({ alarmOn: i % 2 === 1, angleDeg: i % 2 === 1 ? 16 : 5 }), i);
    }
    assert.equal(monitor.recent().length, 3);
    assert.equal(monitor.recent()[0].at, 4);
});
