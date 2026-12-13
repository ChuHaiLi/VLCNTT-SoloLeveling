// Sends one test record to each ThingSpeak channel, and with --push one Pushsafer notification,
// using the keys in backend/.env. No ESP32 or MQTT broker needed.
// Run from web/: npm.cmd --prefix backend run check:cloud [-- --push]
import { createThingSpeakLogger } from "./thingspeak.mjs";
import { createPushsaferNotifier } from "./pushsafer.mjs";

const env = (name) => (process.env[name] || "").trim();
const push = process.argv.includes("--push");
const now = Date.now();
let failed = false;

const cloud = createThingSpeakLogger({
    sampleKey: env("THINGSPEAK_SAMPLE_WRITE_KEY"),
    eventKey: env("THINGSPEAK_EVENT_WRITE_KEY"),
});
const reading = {
    deviceId: "check-cloud", bootId: 1, seq: 1, sensorOk: true, alarmOn: false, angleDeg: 0,
    thresholdOn: 15, thresholdOff: 12, monitoringEnabled: true, modeLedOn: true, lastCommandId: 0, alertsEnabled: true,
};
cloud.event({ code: 0, type: "TEST", at: now, deviceId: "check-cloud", angleDeg: null, message: "Bản ghi thử từ check-cloud" });
await cloud.tick(now, reading);
if (cloud.status().samples.enabled)
{
    // ThingSpeak free accepts one write every 15 s, shared by both channels.
    console.log("Chờ 16 giây trước bản ghi thứ hai (giới hạn của ThingSpeak)...");
    await new Promise((resolve) => setTimeout(resolve, 16000));
    await cloud.tick(Date.now(), reading);
}
const { samples, events } = cloud.status();
for (const [name, channel] of [["mẫu đo", samples], ["sự kiện", events]])
{
    if (!channel.enabled)
    {
        console.log(`ThingSpeak ${name}: chưa có write key trong .env, bỏ qua.`);
    }
    else if (channel.sent === 1)
    {
        console.log(`ThingSpeak ${name}: OK, đã ghi 1 bản.`);
    }
    else
    {
        failed = true;
        console.log(`ThingSpeak ${name}: LỖI - ${channel.lastError}`);
    }
}

if (push)
{
    const notifier = createPushsaferNotifier({
        privateKey: env("PUSHSAFER_PRIVATE_KEY"),
        device: env("PUSHSAFER_DEVICE") || "a",
        publicUrl: env("PUBLIC_URL"),
    });
    if (!notifier.status().enabled)
    {
        failed = true;
        console.log("Pushsafer: chưa có PUSHSAFER_PRIVATE_KEY trong .env.");
    }
    else if (await notifier.notify({ type: "ALARM_ON", at: now, deviceId: "check-cloud", message: "Thông báo thử, không phải cảnh báo thật" }, now))
    {
        const { available } = notifier.status();
        console.log(`Pushsafer: OK, kiểm tra điện thoại.${available === null ? "" : ` Còn ${available} lượt.`}`);
    }
    else
    {
        failed = true;
        console.log(`Pushsafer: LỖI - ${notifier.status().lastError}`);
    }
}
else
{
    console.log("Pushsafer: bỏ qua. Thêm -- --push để gửi thử 1 thông báo (tốn 1 lượt).");
}
process.exitCode = failed ? 1 : 0;
