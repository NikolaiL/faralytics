/* eslint-disable @next/next/no-img-element -- ImageResponse consumes self-contained avatar and word rasters. */
import { OgLogo } from "./OgLogo";
import { Portrait } from "./YearReviewSquare";
import { ChapterSky } from "./ReviewSky";
import { calendarColors, chapterThemes, responseColors } from "~~/lib/review-theme";
import { colorLevel, InputError } from "~~/lib/activity";
import { loadYearReviewAvatars } from "~~/lib/year-review-data";
import { sectionNames, reviewConnectionStats, type ReviewResult } from "~~/lib/year-review";
import { clockSnapshot, type SectionSelection } from "~~/lib/review-selection";
import { calendarLabels, clockAngle, clockLabel, monthNames, reviewCalendar, responseMix } from "~~/lib/review-charts";
import { cloudCanvasWordLimit } from "~~/lib/word-cloud-layout";
import { renderWordCloud } from "~~/lib/word-cloud-artwork";

const n = (x: number) => x.toLocaleString("en-US");
const shorten = (s: string, m: number) => (s.length > m ? s.slice(0, m - 1) + "…" : s);
const sizes = (height: number) => (height === 600 ? 0 : height === 800 ? 1 : 2);
type Canvas = {
  data: ReviewResult;
  selection: SectionSelection;
  h: number;
  theme: (typeof chapterThemes)[keyof typeof chapterThemes];
  avatars: (string | null)[];
};
const labelStyle = { fontSize: 26, fontWeight: 700 };
const numStyle = { fontWeight: 900, lineHeight: 1, letterSpacing: -2 };
function dial({ data, selection: s, h, theme }: Canvas) {
  const { ink, muted, spark, lilac: accent, light } = theme;
  if (s.chapter !== "outgoing" && s.chapter !== "responses") return null;
  const square = h === 1200;
  const d = clockSnapshot(data, s);
  const rank = data.ratings?.[d.label]?.rank;
  const size = [404, 556, 750][sizes(h)];
  const len = s.view === "Hour" ? 24 : s.view === "Month" ? 12 : 7;
  const radius = size * 0.435;
  const angle = (i: number) => (clockAngle(i, s.view) * Math.PI) / 180;
  const tick = (i: number) => (s.view === "Hour" ? String(i).padStart(2, "0") : clockLabel(s.view, i).slice(0, 3));
  return (
    <div
      style={{
        display: "flex",
        flexDirection: square ? "column" : "row",
        alignItems: "center",
        justifyContent: "space-around",
        width: "100%",
        height: "100%",
      }}
    >
      <div
        style={{
          display: "flex",
          width: square ? 1080 : 500,
          flexDirection: "column",
          alignItems: square ? "center" : "flex-start",
          gap: square ? 14 : 20,
        }}
      >
        <div style={{ ...labelStyle, color: accent, fontSize: h === 600 ? 26 : 34 }}>
          {d.label + " by " + s.view.toLowerCase()}
        </div>
        <div
          style={{
            display: "flex",
            fontSize: square ? 80 : h === 600 ? 57 : 67,
            fontWeight: 900,
            letterSpacing: -2,
            lineHeight: 1,
          }}
        >
          {d.caption}
        </div>
        <div style={{ display: "flex", fontSize: h === 600 ? 22 : square ? 28 : 24, color: muted }}>
          {n(d.total) +
            " in 2026" +
            (rank ? " · Rank #" + n(rank) : "") +
            (d.partial && d.slot === d.values.length - 1
              ? " · Month to date"
              : d.max && d.value === d.max
                ? " · Peak " + s.view.toLowerCase()
                : "")}
        </div>
      </div>
      <div
        style={{
          display: "flex",
          position: "relative",
          width: size,
          height: size,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <svg width={size} height={size} viewBox="0 0 1000 1000" style={{ position: "absolute", left: 0, top: 0 }}>
          <circle
            cx="500"
            cy="500"
            r="397"
            fill="none"
            stroke={accent}
            opacity=".4"
            strokeDasharray="3 12"
            strokeWidth="3"
          />
          <circle cx="500" cy="500" r="172" fill={light ? "#fff3e7" : "#130f22"} stroke={accent} strokeWidth="3" />
          {Array.from({ length: len }, (_, i) => {
            const a = angle(i),
              v = d.values[i] ?? 0;
            const x = (r: number) => 500 + r * Math.sin(a),
              y = (r: number) => 500 - r * Math.cos(a);
            return (
              <g key={i}>
                {Array.from({ length: 10 }, (_, j) => {
                  const on = !!v && j < Math.max(1, Math.round((v / d.max) * 10));
                  return (
                    <line
                      key={j}
                      x1={x(195 + j * 19)}
                      y1={y(195 + j * 19)}
                      x2={x(208 + j * 19)}
                      y2={y(208 + j * 19)}
                      stroke={on ? (i === d.slot ? (light ? ink : spark) : light ? "#9c315e" : "#c3a1ff") : ink}
                      opacity={on ? 1 : 0.09}
                      strokeWidth={len === 24 ? 28 : 42}
                    />
                  );
                })}
              </g>
            );
          })}
        </svg>
        {Array.from({ length: len }, (_, i) => (
          <span
            key={i}
            style={{
              position: "absolute",
              left: size / 2 + radius * Math.sin(angle(i)) - 54,
              top: size / 2 - radius * Math.cos(angle(i)) - 16,
              width: 108,
              height: 32,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: size * 0.043,
              fontWeight: 700,
              color: i === d.slot ? (light ? ink : spark) : muted,
              textDecoration: light && i === d.slot ? "underline" : "none",
            }}
          >
            {tick(i)}
          </span>
        ))}
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 8 }}>
          <span
            style={{ ...numStyle, fontSize: Math.min(size * 0.104, (size * 0.48) / n(d.value).length), color: spark }}
          >
            {n(d.value)}
          </span>
          <span style={{ fontSize: size * 0.038, color: muted }}>
            {d.value === 1
              ? { casts: "post", replies: "reply", recasts: "recast", likes: "like", people: "person" }[s.metric]
              : s.metric === "casts"
                ? "posts"
                : s.metric}
          </span>
        </div>
      </div>
    </div>
  );
}
function calendar({ data, selection: s, h, theme }: Canvas) {
  const { ink, muted, spark, lilac: accent } = theme;
  if (s.chapter !== "activity") return null;
  const cal = reviewCalendar(data, s.filter);
  const focus = s.chosen;
  const group = focus === null ? cal : cal.months[focus];
  if (!group) throw new InputError("Month unavailable.");
  const cols = h === 1200 ? 3 : h === 600 ? 6 : 4;
  const cell = h === 1200 ? 25 : h === 800 ? 16 : 14;
  const colors = calendarColors;
  const title = calendarLabels[s.filter][0];
  const info = (
    <div
      style={{ display: "flex", flexDirection: "column", gap: 14, alignItems: h === 1200 ? "center" : "flex-start" }}
    >
      <span style={{ fontSize: 32, fontWeight: 700, color: accent }}>
        {focus === null ? title : clockLabel("Month", focus) + " · " + title}
      </span>
      <span style={{ ...numStyle, fontSize: Math.min(104, 690 / n(group.total).length), color: spark }}>
        {n(group.total)}
      </span>
      <span style={labelStyle}>{n(group.activeDays) + (group.activeDays === 1 ? " active day" : " active days")}</span>
      <span style={labelStyle}>
        {"Longest streak · " + n(group.longestStreak) + (group.longestStreak === 1 ? " day" : " days")}
      </span>
    </div>
  );
  if (focus !== null) {
    const { days, offset } = cal.months[focus];
    const w = h === 1200 ? 128 : 76,
      dy = h === 1200 ? 106 : h === 800 ? 81 : 58;
    return (
      <div
        style={{
          display: "flex",
          flexDirection: h === 1200 ? "column" : "row",
          alignItems: "center",
          justifyContent: "space-around",
          width: "100%",
          height: "100%",
        }}
      >
        {info}
        <div style={{ display: "flex", position: "relative", width: w * 7, height: dy * 6 + 32 }}>
          {["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"].map((key, i) => (
            <span
              key={key}
              style={{
                position: "absolute",
                display: "flex",
                justifyContent: "center",
                left: i * w,
                width: w,
                fontSize: 23,
                color: muted,
              }}
            >
              {key}
            </span>
          ))}
          {days.map(({ date, actions, future }, i) => {
            const level = colorLevel(actions, cal.peak);
            return (
              <div
                key={date}
                style={{
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "center",
                  alignItems: "center",
                  position: "absolute",
                  top: 34 + Math.floor((offset + i) / 7) * dy,
                  left: ((offset + i) % 7) * w,
                  width: w - 5,
                  height: dy - 5,
                  borderRadius: 10,
                  background: future ? "transparent" : colors[level],
                  border: future ? "1px solid #522d9c44" : "none",
                  color: future ? muted : level > 2 ? "white" : "#180e33",
                }}
              >
                <span style={{ fontSize: h === 1200 ? 23 : 16 }}>{date.slice(8)}</span>
                <span
                  style={{ fontWeight: 900, fontSize: Math.min(h === 1200 ? 36 : 22, (w * 1.35) / n(actions).length) }}
                >
                  {future ? "–" : n(actions)}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    );
  }
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        height: "100%",
        width: "100%",
        justifyContent: "space-around",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          fontSize: h === 600 ? 26 : 31,
          fontWeight: 700,
        }}
      >
        <span style={{ color: spark }}>{title + " · " + n(group.total)}</span>
        <span>{n(group.activeDays) + (group.activeDays === 1 ? " active day" : " active days")}</span>
        <span>{"Longest streak · " + n(group.longestStreak) + (group.longestStreak === 1 ? " day" : " days")}</span>
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", width: 1080 }}>
        {cal.months.map(({ days, offset, total, elapsedDays }, i) => (
          <div
            key={i}
            style={{
              width: 1080 / cols - 12,
              margin: "5px 6px",
              borderRadius: 14,
              background: i === cal.busiest ? "white" : "#ffffffab",
              border: "2px solid " + (i === cal.busiest ? spark : "transparent"),
              display: "flex",
              alignItems: "center",
              flexDirection: "column",
              padding: h === 1200 ? 7 : 4,
            }}
          >
            <div
              style={{
                width: "93%",
                display: "flex",
                justifyContent: "space-between",
                fontSize: h === 1200 ? 27 : h === 600 ? 18 : 21,
                marginBottom: 5,
              }}
            >
              <span style={{ color: muted }}>{monthNames[i]}</span>
              <span style={{ fontWeight: 900, color: i === cal.busiest ? spark : ink }}>
                {elapsedDays ? n(total) : "–"}
              </span>
            </div>
            <svg width={cell * 7} height={cell * 6}>
              {days.map(({ actions, date, future }, j) => (
                <rect
                  key={date}
                  x={((offset + j) % 7) * cell}
                  y={Math.floor((offset + j) / 7) * cell}
                  width={cell - 2}
                  height={cell - 2}
                  rx="3"
                  fill={future ? "none" : colors[colorLevel(actions, cal.peak)]}
                  stroke={future ? "#522d9c" : "none"}
                  strokeOpacity="0.3"
                />
              ))}
            </svg>
          </div>
        ))}
      </div>
    </div>
  );
}
function mix({ data, h, theme }: Canvas) {
  const { total, slices } = responseMix(data.received);
  const colors = responseColors;
  const size = [346, 454, 536][sizes(h)];
  return (
    <div
      style={{
        display: "flex",
        width: "100%",
        height: "100%",
        alignItems: "center",
        justifyContent: "space-around",
        flexDirection: h === 1200 ? "column" : "row",
      }}
    >
      <div
        style={{
          display: "flex",
          width: size,
          height: size,
          position: "relative",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <svg width={size} height={size} viewBox="0 0 400 400" style={{ position: "absolute", left: 0, top: 0 }}>
          <circle cx="200" cy="200" r="163" fill="none" stroke={theme.spark} strokeOpacity=".1" strokeWidth="39" />
          {slices.map(({ offset, fraction }, i) => {
            const c = 2 * Math.PI * 163;
            return (
              <circle
                key={i}
                cx="200"
                cy="200"
                r="163"
                fill="none"
                stroke={colors[i]}
                strokeWidth="39"
                strokeDasharray={fraction * c + " " + (1 - fraction) * c}
                strokeDashoffset={-offset * c}
                transform="rotate(-90 200 200)"
              />
            );
          })}
        </svg>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
          <strong style={{ fontSize: Math.min(size * 0.14, size / n(total).length), fontWeight: 900 }}>
            {n(total)}
          </strong>
          <span style={labelStyle}>Responses</span>
        </div>
      </div>
      <div
        style={{ display: "flex", flexDirection: "column", gap: h === 1200 ? 30 : 19, width: h === 1200 ? 850 : 510 }}
      >
        {slices.map(({ label, count, fraction }, i) => (
          <div
            key={label}
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              fontSize: h === 1200 ? 35 : 26,
              color: theme.ink,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <div
                style={{
                  width: 20,
                  height: 20,
                  borderRadius: 10,
                  background: colors[i],
                  border: "1px solid #61134766",
                }}
              />
              <span>{label}</span>
            </div>
            <strong style={{ fontWeight: 900 }}>{n(count) + " · " + (100 * fraction).toFixed(1) + "%"}</strong>
          </div>
        ))}
        <div
          style={{
            display: "flex",
            borderTop: "1px solid #61134766",
            paddingTop: 16,
            fontSize: 27,
            justifyContent: "space-between",
          }}
        >
          <span>Distinct people</span>
          <strong>{n(data.received.people)}</strong>
        </div>
      </div>
    </div>
  );
}
function list({ data, selection: s, h, avatars, theme }: Canvas) {
  const { ink, muted, spark, lilac: accent } = theme;
  const size = sizes(h);
  const people = s.chapter === "people",
    channels = s.chapter === "channels";
  const rows = people
    ? data.mutual.map((p, i) => ({
        label: p.profile.username ? "@" + p.profile.username : "FID " + p.profile.fid,
        value: p.mutual,
        detail: n(p.sent) + " sent  ·  " + n(p.received) + " received",
        avatar: avatars[i + 1],
      }))
    : channels
      ? (data.channels?.top ?? []).map((row) => ({
          label: "/" + row.id,
          value: row.posts,
          detail: data.channelRanks?.[row.id] ? "Rank #" + n(data.channelRanks[row.id]) : "",
          avatar: null,
        }))
      : reviewConnectionStats(data.follows).map(([label, value]) => ({
          label,
          value,
          detail: data.ratings?.[label] ? "Rank #" + n(data.ratings[label].rank) : "",
          avatar: null,
        }));
  if (!rows.length) throw new InputError("No captured results for this chapter.");
  const max = Math.max(...rows.map((r) => r.value), 1);
  const height = [43, 65, 104][size];
  const sub = people
    ? "Mutual score · the lower of sent and received"
    : channels
      ? n(data.channels!.posts) + " original posts in " + data.channels!.count + " channels"
      : "Unique accounts in each direction";
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-around",
        width: "100%",
        height: "100%",
      }}
    >
      <span style={{ color: muted, fontSize: [24, 29, 36][size] }}>{sub}</span>
      {rows.map(({ label, value, detail, avatar }, i) => (
        <div
          key={i}
          style={{ display: "flex", alignItems: "center", gap: 18, height: people ? height : height * 1.35 }}
        >
          {people && <Portrait name={label} image={avatar} size={height - 2} />}
          <div style={{ display: "flex", flexDirection: "column", gap: h === 1200 ? 14 : 6, flex: 1 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={{ fontSize: people ? [25, 32, 39][size] : [30, 39, 46][size], fontWeight: 700 }}>
                {shorten(label, people ? 19 : 27)}
              </span>
              <span style={{ fontSize: [20, 24, 27][size], color: muted }}>{detail}</span>
            </div>
            {!people && (
              <div
                style={{
                  display: "flex",
                  width: "100%",
                  height: [10, 16, 23][size],
                  borderRadius: 12,
                  background: ink + "22",
                }}
              >
                <div
                  style={{
                    width: (value / max) * 100 + "%",
                    height: "100%",
                    borderRadius: 12,
                    background: channels ? (i === 0 ? ink : spark) : [accent, "#ff9b94", spark, "#ff9b94"][i],
                  }}
                />
              </div>
            )}
          </div>
          <strong
            style={{
              ...numStyle,
              color: people || !i ? spark : ink,
              width: people ? 163 : 215,
              textAlign: "right",
              fontSize: Math.min(
                people ? [28, 37, 50][size] : [42, 51, 67][size],
                (people ? 232 : 315) / n(value).length,
              ),
            }}
          >
            {n(value)}
          </strong>
        </div>
      ))}
      {channels && !!data.channels?.other && (
        <span style={{ color: muted, fontSize: 24 }}>Other channels · {n(data.channels.other)} posts</span>
      )}
    </div>
  );
}
async function words({ data, h, theme }: Canvas) {
  const { ink, lilac: accent } = theme;
  if (!data.words.length) throw new InputError("No captured words.");
  const height = h === 600 ? 355 : h === 800 ? 461 : 630;
  const cloud = await renderWordCloud(data.words.slice(0, cloudCanvasWordLimit), height);
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        width: "100%",
        height: "100%",
        alignItems: "center",
        justifyContent: "space-around",
      }}
    >
      <img src={"data:image/png;base64," + cloud.toString("base64")} alt="" width={1080} height={height} />
      <div style={{ display: "flex", width: 1080, justifyContent: "space-around", alignItems: "center" }}>
        {data.words.slice(0, 3).map(([word, count]) => (
          <div key={word} style={{ display: "flex", gap: 14, fontSize: h === 1200 ? 35 : 25, color: accent }}>
            <span>{shorten(word, 11)}</span>
            <strong style={{ fontWeight: 900, color: ink }}>{n(count)}</strong>
          </div>
        ))}
      </div>
    </div>
  );
}

export async function chapterArtwork(data: ReviewResult, selection: SectionSelection, h: 600 | 800 | 1200) {
  const { chapter } = selection;
  const index = sizes(h);
  const theme = chapterThemes[chapter];
  const { ink, muted, spark } = theme;
  const avatars = await loadYearReviewAvatars(data);
  const name = data.profile.username ? "@" + data.profile.username : "FID " + data.profile.fid;
  const args = { data, selection, h, theme, avatars };
  const content =
    chapter === "activity"
      ? calendar(args)
      : chapter === "words"
        ? await words(args)
        : chapter === "outgoing" || chapter === "responses"
          ? selection.mix
            ? mix(args)
            : dial(args)
          : list(args);
  const title = chapter === "responses" && selection.mix ? "Response mix" : sectionNames[chapter];
  const top = [135, 170, 202][index],
    bottom = [50, 65, 85][index];
  return (
    <div
      style={{
        display: "flex",
        position: "relative",
        width: 1200,
        height: h,
        color: ink,
        fontFamily: "FaralyticsSans",
        backgroundColor: theme.paper,
      }}
    >
      <ChapterSky kind={chapter} fid={data.profile.fid} height={h} />
      <div
        style={{
          display: "flex",
          position: "absolute",
          top: 23,
          left: 60,
          right: 60,
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <OgLogo monochrome={spark} />
        <div style={{ display: "flex", alignItems: "center", gap: 15, fontWeight: 700, fontSize: [29, 32, 38][index] }}>
          {shorten(name, 25)}
          <Portrait image={avatars[0]} name={name} size={[49, 61, 79][index]} />
        </div>
      </div>
      <div
        style={{
          display: "flex",
          position: "absolute",
          top: [78, 96, 114][index],
          left: 60,
          alignItems: "center",
          gap: 22,
          fontWeight: 900,
          letterSpacing: -2,
          lineHeight: 1,
          fontSize: [47, 58, 70][index],
        }}
      >
        <span style={{ color: spark }}>2026</span>
        <span>{title}</span>
      </div>
      <div style={{ display: "flex", position: "absolute", left: 60, top, width: 1080, height: h - top - bottom }}>
        {content}
      </div>
      <div
        style={{
          display: "flex",
          position: "absolute",
          bottom: [15, 21, 30][index],
          left: 60,
          right: 60,
          justifyContent: "space-between",
          color: muted,
          fontSize: [17, 19, 22][index],
        }}
      >
        <span>Captured activity · UTC</span>
        <span>{"created with viniapp · " + new Date().toISOString().slice(0, 19).replace("T", " ") + " UTC"}</span>
      </div>
    </div>
  );
}
