// Cloud log on ThingSpeak: one channel for periodic samples, one for events.
// The free license rejects writes closer than 15 s. On the real account (13/12/2026) two channels
// written 16 s apart each were still rejected when their writes came close together, so both
// channels share one write slot: at most one write every writeGapMs, events first, then samples.

export const THINGSPEAK_UPDATE_URL = "https://api.thingspeak.com/update";

const bit = (value) => (value ? 1 : 0);

export function sampleFields(reading)
{
    const paused = reading.monitoringEnabled === false;
    const fields = {
        field2: bit(reading.alarmOn),
        field4: bit(!paused),
        field5: reading.thresholdOn,
        field6: reading.thresholdOff,
    };
    if (Number.isFinite(reading.angleDeg))
    {
        fields.field1 = Math.round(reading.angleDeg * 10) / 10;
    }
    if (!paused)
    {
        fields.field3 = bit(reading.sensorOk);
    }
    if (typeof reading.alertsEnabled === "boolean")
    {
        fields.field7 = bit(reading.alertsEnabled);
    }
    return fields;
}

export function eventFields(event)
{
    const fields = { field1: event.code, status: `${event.type}: ${event.message}` };
    if (Number.isFinite(event.angleDeg))
    {
        fields.field2 = Math.round(event.angleDeg * 10) / 10;
    }
    return fields;
}

export function createThingSpeakLogger({
    sampleKey = "",
    eventKey = "",
    fetchImpl = globalThis.fetch,
    url = THINGSPEAK_UPDATE_URL,
    sampleIntervalMs = 20000,
    writeGapMs = 16000,
    maxQueue = 50,
    maxAttempts = 5,
    log = console,
} = {})
{
    const channels = {
        sample: { name: "samples", key: sampleKey, busy: false, lastAttemptAt: -Infinity, lastOkAt: null, lastError: null, sent: 0 },
        event: { name: "events", key: eventKey, busy: false, lastAttemptAt: -Infinity, lastOkAt: null, lastError: null, sent: 0 },
    };
    const queue = [];
    let lastWriteAt = -Infinity;

    async function post(channel, fields, createdAt)
    {
        channel.busy = true;
        try
        {
            const body = new URLSearchParams({ api_key: channel.key, created_at: new Date(createdAt).toISOString() });
            for (const [name, value] of Object.entries(fields))
            {
                body.set(name, String(value));
            }
            const response = await fetchImpl(url, {
                method: "POST",
                headers: { "Content-Type": "application/x-www-form-urlencoded" },
                body,
                signal: AbortSignal.timeout(8000),
            });
            const text = (await response.text()).trim();
            if (!response.ok || !(Number(text) > 0))
            {
                // ThingSpeak answers "0" (or 429) when a write is rejected, usually the 15 s limit.
                throw new Error(response.ok ? "ThingSpeak từ chối bản ghi (quá nhanh hoặc sai key)" : `HTTP ${response.status}`);
            }
            channel.lastOkAt = Date.now();
            channel.lastError = null;
            channel.sent += 1;
            return true;
        }
        catch (error)
        {
            channel.lastError = error.name === "TimeoutError" ? "Hết thời gian chờ ThingSpeak" : error.message;
            log.warn(`ThingSpeak ${channel.name}: ${channel.lastError}`);
            return false;
        }
        finally
        {
            channel.busy = false;
        }
    }

    function event(item)
    {
        if (!eventKey)
        {
            return;
        }
        queue.push({ item, attempts: 0 });
        if (queue.length > maxQueue)
        {
            queue.shift();
        }
    }

    // Called about once per second. `reading` is the fresh telemetry, or null when the device is stale.
    // Returns a promise of [ok] for the write it started, or [] when nothing was due.
    function tick(now = Date.now(), reading = null)
    {
        const sample = channels.sample;
        const events = channels.event;
        if (sample.busy || events.busy || now - lastWriteAt < writeGapMs)
        {
            return Promise.resolve([]);
        }
        if (eventKey && queue.length > 0)
        {
            lastWriteAt = now;
            events.lastAttemptAt = now;
            const entry = queue[0];
            entry.attempts += 1;
            return post(events, eventFields(entry.item), entry.item.at).then((ok) =>
            {
                if ((ok || entry.attempts >= maxAttempts) && queue[0] === entry)
                {
                    queue.shift();
                }
                return [ok];
            });
        }
        if (sampleKey && reading && now - sample.lastAttemptAt >= sampleIntervalMs)
        {
            lastWriteAt = now;
            sample.lastAttemptAt = now;
            return post(sample, sampleFields(reading), now).then((ok) => [ok]);
        }
        return Promise.resolve([]);
    }

    function status()
    {
        const view = (channel) => ({ enabled: Boolean(channel.key), lastOkAt: channel.lastOkAt, lastError: channel.lastError, sent: channel.sent });
        return { samples: view(channels.sample), events: { ...view(channels.event), queued: queue.length } };
    }

    return { event, tick, status };
}
