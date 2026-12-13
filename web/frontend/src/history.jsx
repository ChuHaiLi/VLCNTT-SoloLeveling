import React, { useEffect, useState } from "react";

const HISTORY_REFRESH_MS = 20000;
const WINDOW_MS = 60 * 60 * 1000;
const GAP_MS = 65000;

const ALERT_TYPES = new Set(["ALARM_ON", "SENSOR_FAULT", "DEVICE_OFFLINE"]);
const GOOD_TYPES = new Set(["ALARM_OFF", "SENSOR_OK", "DEVICE_ONLINE", "MONITORING_RESUMED"]);

const timeText = (value) => new Date(value).toLocaleTimeString("vi-VN", { hour12: false });
const dateTimeText = (value) => new Date(value).toLocaleString("vi-VN", { hour12: false });
const clockText = (value) => new Date(value).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit", hour12: false });

function useCloudHistory()
{
    const [history, setHistory] = useState(null);
    const [error, setError] = useState(null);

    useEffect(() =>
    {
        let alive = true;
        async function load()
        {
            try
            {
                const response = await fetch("/api/history", { cache: "no-store", signal: AbortSignal.timeout(12000) });
                const data = await response.json();
                if (!response.ok)
                {
                    throw new Error(data.error || "Không đọc được lịch sử.");
                }
                if (alive)
                {
                    setHistory(data);
                    setError(null);
                }
            }
            catch (problem)
            {
                if (alive)
                {
                    setError(problem.name === "TimeoutError" ? "Hết thời gian chờ đọc lịch sử từ cloud." : problem.message);
                }
            }
        }
        load();
        const timer = setInterval(load, HISTORY_REFRESH_MS);
        return () =>
        {
            alive = false;
            clearInterval(timer);
        };
    }, []);

    return { history, error };
}

function AngleChart({ samples })
{
    const points = samples
        .map((sample) => ({ ...sample, time: Date.parse(sample.at) }))
        .sort((a, b) => a.time - b.time);
    const end = points.length ? points[points.length - 1].time : Date.now();
    const start = Math.max(end - WINDOW_MS, points.length ? points[0].time : end - WINDOW_MS);
    const visible = points.filter((point) => point.time >= start);
    const angles = visible.filter((point) => Number.isFinite(point.angleDeg));
    const latest = [...visible].reverse().find((point) => Number.isFinite(point.thresholdOn));
    const thresholdOn = latest?.thresholdOn ?? null;
    const thresholdOff = latest?.thresholdOff ?? null;

    if (angles.length === 0)
    {
        return <p className="field-hint chart-empty">Chưa có góc đo nào được lưu trên cloud trong 1 giờ qua.</p>;
    }

    const width = 640;
    const height = 230;
    const pad = { left: 42, right: 14, top: 12, bottom: 30 };
    const top = Math.max(30, Math.ceil((Math.max(...angles.map((point) => point.angleDeg), thresholdOn ?? 0) + 5) / 10) * 10);
    const span = Math.max(end - start, 60000);
    const x = (time) => pad.left + ((time - start) / span) * (width - pad.left - pad.right);
    const y = (angle) => pad.top + (1 - angle / top) * (height - pad.top - pad.bottom);

    // Break the line where the device was paused, had a sensor fault or sent nothing for a while.
    let path = "";
    let previous = null;
    for (const point of visible)
    {
        if (!Number.isFinite(point.angleDeg))
        {
            previous = null;
            continue;
        }
        const command = previous && point.time - previous.time <= GAP_MS ? "L" : "M";
        path += `${command}${x(point.time).toFixed(1)},${y(point.angleDeg).toFixed(1)}`;
        previous = point;
    }
    const yTicks = Array.from({ length: top / 10 + 1 }, (_, index) => index * 10).filter((value) => top <= 60 || value % 20 === 0);
    const xTicks = Array.from({ length: 5 }, (_, index) => start + (span * index) / 4);
    const peak = Math.max(...angles.map((point) => point.angleDeg));
    const alarms = angles.filter((point) => point.alarmOn);
    const summary = `Biểu đồ góc nghiêng từ ${clockText(start)} đến ${clockText(end)}, ${angles.length} mẫu, lớn nhất ${peak.toLocaleString("vi-VN")}°, ${alarms.length} mẫu đang cảnh báo.`;

    return (
        <figure className="chart">
            <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={summary}>
                {yTicks.map((value) => (
                    <g key={value}>
                        <line className="grid-line" x1={pad.left} x2={width - pad.right} y1={y(value)} y2={y(value)} />
                        <text className="axis-label" x={pad.left - 8} y={y(value) + 4} textAnchor="end">{value}°</text>
                    </g>
                ))}
                {xTicks.map((time, index) => (
                    <text key={time} className="axis-label" x={x(time)} y={height - 8}
                        textAnchor={index === 0 ? "start" : index === xTicks.length - 1 ? "end" : "middle"}>{clockText(time)}</text>
                ))}
                {Number.isFinite(thresholdOff) && <line className="threshold off" x1={pad.left} x2={width - pad.right} y1={y(thresholdOff)} y2={y(thresholdOff)} />}
                {Number.isFinite(thresholdOn) && <line className="threshold on" x1={pad.left} x2={width - pad.right} y1={y(thresholdOn)} y2={y(thresholdOn)} />}
                <path className="angle-line" d={path} />
                {alarms.map((point) => <circle key={point.at} className="alarm-dot" cx={x(point.time)} cy={y(point.angleDeg)} r="3.5" />)}
            </svg>
            <figcaption className="chart-legend">
                <span className="legend legend-angle">Góc nghiêng</span>
                {Number.isFinite(thresholdOn) && <span className="legend legend-on">Ngưỡng bật {thresholdOn}°</span>}
                {Number.isFinite(thresholdOff) && <span className="legend legend-off">Ngưỡng tắt {thresholdOff}°</span>}
                {alarms.length > 0 && <span className="legend legend-alarm">Mẫu đang cảnh báo</span>}
            </figcaption>
        </figure>
    );
}

function EventList({ events, source })
{
    if (events.length === 0)
    {
        return <p className="field-hint">Chưa có sự kiện nào.</p>;
    }
    return (
        <div className="table-wrap">
            <table className="events">
                <caption className="visually-hidden">Lịch sử sự kiện {source}</caption>
                <thead>
                    <tr><th scope="col">Thời gian</th><th scope="col">Sự kiện</th></tr>
                </thead>
                <tbody>
                    {events.map((event, index) => (
                        <tr key={`${event.at}-${index}`} className={ALERT_TYPES.has(event.type) ? "alert" : GOOD_TYPES.has(event.type) ? "good" : ""}>
                            <td>{dateTimeText(event.at)}</td>
                            <td>{event.message}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}

export function HistoryPanel({ localEvents })
{
    const { history, error } = useCloudHistory();
    const cloudOn = history?.enabled === true;
    const cloudEvents = history?.events ?? [];
    const problems = [error, ...(history?.errors ?? [])].filter(Boolean);
    // Without cloud channels, fall back to the events this backend saw since it started.
    const events = cloudOn ? cloudEvents : (localEvents ?? []).map((event) => ({ ...event, at: new Date(event.at).toISOString() }));

    return (
        <section className="card history" aria-labelledby="history-title">
            <div className="reading-heading">
                <h2 id="history-title">Lịch sử trên cloud</h2>
                <span className={`mode-badge ${cloudOn && problems.length === 0 ? "active" : "paused"}`}>
                    {!history && !error ? "Đang tải" : cloudOn ? (problems.length ? "Lỗi đọc cloud" : "ThingSpeak") : "Chưa bật cloud"}
                </span>
            </div>
            <p className="field-hint">
                {cloudOn
                    ? `Dữ liệu đọc lại từ ThingSpeak, cập nhật mỗi 20 giây. Lần đọc cuối: ${history.fetchedAt ? timeText(history.fetchedAt) : "—"}.`
                    : "Backend chưa có channel ThingSpeak. Bảng dưới chỉ là sự kiện trong RAM từ lúc backend chạy."}
            </p>
            {problems.map((problem) => <p key={problem} className="field-hint error">{problem}</p>)}
            <div className="history-grid">
                <div>
                    <h3>Góc nghiêng 1 giờ gần nhất</h3>
                    {cloudOn ? <AngleChart samples={history.samples ?? []} /> : <p className="field-hint chart-empty">Cần bật channel mẫu đo để vẽ biểu đồ.</p>}
                </div>
                <div>
                    <h3>Sự kiện gần đây</h3>
                    <EventList events={events} source={cloudOn ? "từ ThingSpeak" : "trong RAM"} />
                </div>
            </div>
        </section>
    );
}

function sinceText(value)
{
    return value ? timeText(value) : "Chưa có";
}

export function CloudStatus({ cloud })
{
    const thingspeak = cloud?.thingspeak;
    const pushsafer = cloud?.pushsafer;
    const channelState = (channel, extra = "") =>
    {
        if (!channel?.enabled)
        {
            return "Chưa bật";
        }
        if (channel.lastError)
        {
            return `Lỗi: ${channel.lastError}`;
        }
        return `Gửi lúc ${sinceText(channel.lastOkAt)}${extra}`;
    };

    return (
        <section className="card details cloud" aria-labelledby="cloud-title">
            <h2 id="cloud-title">Cloud và thông báo</h2>
            <dl>
                <div><dt>Mẫu đo lên ThingSpeak</dt><dd>{channelState(thingspeak?.samples)}</dd></div>
                <div><dt>Sự kiện lên ThingSpeak</dt><dd>{channelState(thingspeak?.events, thingspeak?.events?.queued ? `, chờ ${thingspeak.events.queued}` : "")}</dd></div>
                <div><dt>Thông báo Pushsafer</dt><dd>{!pushsafer?.enabled ? "Chưa bật" : pushsafer.lastError ? `Lỗi: ${pushsafer.lastError}` : `Đã gửi ${pushsafer.sent}, lần cuối ${sinceText(pushsafer.lastSentAt)}`}</dd></div>
            </dl>
            <p className="field-hint">Điện thoại nhận thông báo khi khay vượt ngưỡng, cảm biến lỗi hoặc mất kết nối thiết bị.</p>
            {(thingspeak?.links?.samples || thingspeak?.links?.events) && (
                <p className="field-hint">
                    Kênh ThingSpeak:{" "}
                    {thingspeak.links.samples && <a href={thingspeak.links.samples} target="_blank" rel="noreferrer">mẫu đo</a>}
                    {thingspeak.links.samples && thingspeak.links.events && " · "}
                    {thingspeak.links.events && <a href={thingspeak.links.events} target="_blank" rel="noreferrer">sự kiện</a>}
                </p>
            )}
        </section>
    );
}
