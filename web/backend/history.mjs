// Reads the history back from ThingSpeak so the web page can show it without anyone logging in
// to ThingSpeak. Read keys stay on the backend. Results are cached to keep API calls low.

export const THINGSPEAK_API = "https://api.thingspeak.com";

const toNumber = (value) => (value === null || value === undefined || value === "" ? null : Number(value));
const toBool = (value) => (value === null || value === undefined || value === "" ? null : Number(value) === 1);

export function parseSamples(feeds)
{
    return feeds.map((feed) => ({
        at: feed.created_at,
        angleDeg: toNumber(feed.field1),
        alarmOn: toBool(feed.field2),
        sensorOk: toBool(feed.field3),
        monitoring: toBool(feed.field4),
        thresholdOn: toNumber(feed.field5),
        thresholdOff: toNumber(feed.field6),
        alertsEnabled: toBool(feed.field7),
    })).filter((sample) => !Number.isNaN(Date.parse(sample.at)));
}

export function parseEvents(feeds)
{
    return feeds.map((feed) =>
    {
        const status = typeof feed.status === "string" ? feed.status : "";
        const split = status.indexOf(": ");
        return {
            at: feed.created_at,
            code: toNumber(feed.field1),
            angleDeg: toNumber(feed.field2),
            type: split > 0 ? status.slice(0, split) : null,
            message: split > 0 ? status.slice(split + 2) : status,
        };
    }).filter((event) => !Number.isNaN(Date.parse(event.at))).reverse();
}

export function createCloudHistory({
    sampleChannelId = "",
    sampleReadKey = "",
    eventChannelId = "",
    eventReadKey = "",
    fetchImpl = globalThis.fetch,
    api = THINGSPEAK_API,
    cacheMs = 20000,
    sampleResults = 180,
    eventResults = 15,
    log = console,
} = {})
{
    const validId = (id) => /^\d+$/.test(id);
    const enabled = validId(sampleChannelId) || validId(eventChannelId);
    let cache = null;
    let inFlight = null;

    async function readFeeds(channelId, readKey, params)
    {
        const query = new URLSearchParams(params);
        if (readKey)
        {
            query.set("api_key", readKey);
        }
        const response = await fetchImpl(`${api}/channels/${channelId}/feeds.json?${query}`, {
            signal: AbortSignal.timeout(8000),
        });
        if (!response.ok)
        {
            throw new Error(response.status === 400 || response.status === 401 || response.status === 404
                ? "Sai channel ID hoặc read key" : `HTTP ${response.status}`);
        }
        const body = await response.json();
        if (body === -1 || body === "-1")
        {
            // ThingSpeak's answer for a private channel read without a valid key.
            throw new Error("Sai channel ID hoặc read key");
        }
        if (!body || !Array.isArray(body.feeds))
        {
            throw new Error("ThingSpeak trả dữ liệu không hợp lệ");
        }
        return body.feeds;
    }

    async function load(now)
    {
        const result = { enabled: true, fetchedAt: new Date(now).toISOString(), samples: [], events: [], errors: [] };
        const jobs = [];
        if (validId(sampleChannelId))
        {
            jobs.push(readFeeds(sampleChannelId, sampleReadKey, { results: sampleResults })
                .then((feeds) => { result.samples = parseSamples(feeds); })
                .catch((error) => { result.errors.push(`Mẫu đo: ${error.name === "TimeoutError" ? "hết thời gian chờ" : error.message}`); }));
        }
        if (validId(eventChannelId))
        {
            jobs.push(readFeeds(eventChannelId, eventReadKey, { results: eventResults, status: "true" })
                .then((feeds) => { result.events = parseEvents(feeds); })
                .catch((error) => { result.errors.push(`Sự kiện: ${error.name === "TimeoutError" ? "hết thời gian chờ" : error.message}`); }));
        }
        await Promise.all(jobs);
        for (const message of result.errors)
        {
            log.warn(`ThingSpeak read: ${message}`);
        }
        return result;
    }

    async function get(now = Date.now())
    {
        if (!enabled)
        {
            return { enabled: false, fetchedAt: null, samples: [], events: [], errors: [] };
        }
        if (cache && now - cache.loadedAt < cacheMs)
        {
            return cache.value;
        }
        if (!inFlight)
        {
            inFlight = load(now).then((value) =>
            {
                cache = { loadedAt: now, value };
                return value;
            }).finally(() =>
            {
                inFlight = null;
            });
        }
        return inFlight;
    }

    return { get };
}
