import mqtt from "mqtt";
import { fileURLToPath } from "node:url";
import { STALE_MS, validateTelemetry } from "./state.mjs";
import { createMonitoringController } from "./control.mjs";
import { createApp } from "./app.mjs";
import { createEventMonitor, DEFAULT_OFFLINE_MS } from "./events.mjs";
import { createThingSpeakLogger } from "./thingspeak.mjs";
import { createPushsaferNotifier } from "./pushsafer.mjs";
import { createCloudHistory } from "./history.mjs";

const port = Number(process.env.PORT || 3000);
const topic = process.env.MQTT_TOPIC || "tilt-tray/telemetry";
const broker = process.env.MQTT_URL || "mqtt://127.0.0.1:1883";
const options = {
    clientId: `tilt-tray-backend-${Math.random().toString(16).slice(2, 10)}`,
    clean: true,
    queueQoSZero: false,
};
if (process.env.MQTT_USER)
{
    options.username = process.env.MQTT_USER;
    options.password = process.env.MQTT_PASSWORD || "";
}

let latest = null;
let lastReceivedAt = 0;
let brokerConnected = false;

const client = mqtt.connect(broker, options);
const getState = () => ({ latest, lastReceivedAt, brokerConnected });
const control = createMonitoringController({
    client,
    getState,
    commandPrefix: process.env.MQTT_COMMAND_TOPIC || "tilt-tray/command",
});
const env = (name) => (process.env[name] || "").trim();
const monitor = createEventMonitor({ offlineMs: Number(env("OFFLINE_NOTIFY_MS")) || DEFAULT_OFFLINE_MS });
const cloud = createThingSpeakLogger({
    sampleKey: env("THINGSPEAK_SAMPLE_WRITE_KEY"),
    eventKey: env("THINGSPEAK_EVENT_WRITE_KEY"),
});
const notifier = createPushsaferNotifier({
    privateKey: env("PUSHSAFER_PRIVATE_KEY"),
    device: env("PUSHSAFER_DEVICE") || "a",
    publicUrl: env("PUBLIC_URL"),
});
const history = createCloudHistory({
    sampleChannelId: env("THINGSPEAK_SAMPLE_CHANNEL_ID"),
    sampleReadKey: env("THINGSPEAK_SAMPLE_READ_KEY"),
    eventChannelId: env("THINGSPEAK_EVENT_CHANNEL_ID"),
    eventReadKey: env("THINGSPEAK_EVENT_READ_KEY"),
});
const channelLink = (id) => (/^\d+$/.test(id) ? `https://thingspeak.mathworks.com/channels/${id}` : null);
const links = {
    samples: channelLink(env("THINGSPEAK_SAMPLE_CHANNEL_ID")),
    events: channelLink(env("THINGSPEAK_EVENT_CHANNEL_ID")),
};

function handleEvents(events)
{
    for (const event of events)
    {
        console.log(`EVENT ${event.type}: ${event.message}`);
        cloud.event(event);
        notifier.notify(event);
    }
}

const app = createApp({
    getState,
    setMonitoring: control.setMonitoring,
    setAlertSettings: control.setAlertSettings,
    getExtras: () => ({
        cloud: { thingspeak: { ...cloud.status(), links }, pushsafer: notifier.status() },
        events: monitor.recent(),
    }),
    getHistory: () => history.get(),
    webUser: env("WEB_USER") || "admin",
    webPassword: env("WEB_PASSWORD"),
    staticDir: fileURLToPath(new URL("../frontend/dist", import.meta.url)),
});

setInterval(() =>
{
    const now = Date.now();
    handleEvents(monitor.check(now));
    const fresh = latest && now - lastReceivedAt <= STALE_MS ? latest : null;
    cloud.tick(now, fresh);
}, 1000).unref();
client.on("connect", () =>
{
    client.subscribe(topic, { qos: 0 }, (error) =>
    {
        if (error)
        {
            console.error("Cannot subscribe", error.message);
        }
        brokerConnected = !error;
    });
});
client.on("reconnect", () =>
{
    brokerConnected = false;
});
client.on("close", () =>
{
    brokerConnected = false;
    control.disconnected();
});
client.on("error", (error) =>
{
    console.error("MQTT:", error.message);
});
client.on("message", (receivedTopic, payload) =>
{
    if (receivedTopic !== topic || payload.length > 1024)
    {
        return;
    }
    try
    {
        const parsed = validateTelemetry(JSON.parse(payload.toString("utf8")));
        if (parsed)
        {
            if (latest && parsed.deviceId === latest.deviceId && parsed.bootId === latest.bootId && parsed.seq <= latest.seq)
            {
                return;
            }
            latest = parsed;
            lastReceivedAt = Date.now();
            control.observe(parsed);
            handleEvents(monitor.observe(parsed, lastReceivedAt));
        }
    }
    catch
    {
        // Ignore malformed messages so the service stays available.
    }
});

app.listen(port, "127.0.0.1", () =>
{
    console.log(`Backend at http://127.0.0.1:${port}`);
    console.log(`MQTT ${broker}, topic ${topic}`);
    const on = (value) => (value ? "bật" : "tắt");
    const { samples, events } = cloud.status();
    console.log(`Mật khẩu web: ${on(env("WEB_PASSWORD"))}. ThingSpeak mẫu đo: ${on(samples.enabled)}, sự kiện: ${on(events.enabled)}. Pushsafer: ${on(notifier.status().enabled)}`);
});
