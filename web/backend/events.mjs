// Turns the stream of validated telemetry into discrete device events.
// Events feed the cloud log (ThingSpeak), phone notifications (Pushsafer) and the web history list.

export const EVENTS = Object.freeze({
    ALARM_ON: 1,
    ALARM_OFF: 2,
    SENSOR_FAULT: 3,
    SENSOR_OK: 4,
    MONITORING_PAUSED: 5,
    MONITORING_RESUMED: 6,
    SETTINGS_CHANGED: 7,
    DEVICE_OFFLINE: 8,
    DEVICE_ONLINE: 9,
    DEVICE_REBOOT: 10,
});

export const DEFAULT_OFFLINE_MS = 30000;

function degrees(value)
{
    return Number.isFinite(value) ? `${(Math.round(value * 10) / 10).toLocaleString("vi-VN")}°` : null;
}

function isFault(reading)
{
    return reading.monitoringEnabled !== false && !reading.sensorOk;
}

function settingsText(reading)
{
    const mode = reading.alertsEnabled === false ? "Chỉ gửi góc" : "Đo và cảnh báo";
    return `${mode}, ngưỡng bật ${reading.thresholdOn}° / tắt ${reading.thresholdOff}°`;
}

function sameSettings(a, b)
{
    return a.thresholdOn === b.thresholdOn && a.thresholdOff === b.thresholdOff &&
        (a.alertsEnabled ?? true) === (b.alertsEnabled ?? true);
}

export function createEventMonitor({ offlineMs = DEFAULT_OFFLINE_MS, historySize = 20 } = {})
{
    let previous = null;
    let lastReceivedAt = 0;
    let offline = false;
    const history = [];

    function make(type, at, reading, message)
    {
        const event = {
            code: EVENTS[type],
            type,
            at,
            deviceId: reading?.deviceId ?? null,
            angleDeg: Number.isFinite(reading?.angleDeg) ? reading.angleDeg : null,
            message,
        };
        history.unshift(event);
        history.length = Math.min(history.length, historySize);
        return event;
    }

    function observe(reading, now = Date.now())
    {
        const events = [];
        const prev = previous;
        if (!prev || offline)
        {
            events.push(make("DEVICE_ONLINE", now, reading,
                prev ? "Thiết bị gửi dữ liệu trở lại" : "Thiết bị bắt đầu gửi dữ liệu"));
        }
        if (prev && (prev.deviceId !== reading.deviceId || prev.bootId !== reading.bootId))
        {
            events.push(make("DEVICE_REBOOT", now, reading, `ESP32 khởi động lại (${reading.deviceId})`));
        }
        const wasPaused = prev ? prev.monitoringEnabled === false : false;
        const paused = reading.monitoringEnabled === false;
        if (prev && wasPaused !== paused)
        {
            events.push(paused
                ? make("MONITORING_PAUSED", now, reading, "Tạm dừng giám sát")
                : make("MONITORING_RESUMED", now, reading, "Bắt đầu giám sát"));
        }
        if (prev && !sameSettings(prev, reading))
        {
            events.push(make("SETTINGS_CHANGED", now, reading, `Đổi cài đặt: ${settingsText(reading)}`));
        }
        const wasFault = prev ? isFault(prev) : false;
        const fault = isFault(reading);
        if (fault && !wasFault)
        {
            events.push(make("SENSOR_FAULT", now, reading, "Lỗi đọc cảm biến MPU6050"));
        }
        else if (!fault && wasFault && !paused)
        {
            events.push(make("SENSOR_OK", now, reading, "Cảm biến đọc lại bình thường"));
        }
        const wasAlarm = prev ? prev.alarmOn : false;
        if (reading.alarmOn && !wasAlarm)
        {
            // The angle is the one in this telemetry packet. A fast tilt can cross the on-threshold and
            // come back between two packets, so the angle here may already be below it (hysteresis).
            events.push(make("ALARM_ON", now, reading,
                `Bật cảnh báo nghiêng: góc ${degrees(reading.angleDeg) ?? "?"} (ngưỡng bật ${reading.thresholdOn}°)`));
        }
        else if (!reading.alarmOn && wasAlarm)
        {
            const angle = degrees(reading.angleDeg);
            events.push(make("ALARM_OFF", now, reading, angle ? `Hết cảnh báo nghiêng (góc ${angle})` : "Hết cảnh báo nghiêng"));
        }
        previous = reading;
        lastReceivedAt = now;
        offline = false;
        return events;
    }

    function check(now = Date.now())
    {
        if (!previous || offline || now - lastReceivedAt <= offlineMs)
        {
            return [];
        }
        offline = true;
        const seconds = Math.round(offlineMs / 1000);
        return [make("DEVICE_OFFLINE", now, { deviceId: previous.deviceId }, `Mất dữ liệu từ thiết bị hơn ${seconds} giây`)];
    }

    function recent()
    {
        return history.slice();
    }

    return { observe, check, recent };
}
