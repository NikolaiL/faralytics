/* eslint-disable @next/next/no-img-element -- ImageResponse embeds the avatar bytes. */
import "server-only";
import { OgLogo } from "./OgLogo";
import { loadAvatar } from "~~/lib/avatar";
import { utcDate } from "~~/lib/activity";
import {
  peakActor,
  peakColors,
  peakTypes,
  peakSummary,
  peakPeriodLabel,
  weekdays,
  hour,
  type PeakData,
  type PeakSelection,
} from "~~/lib/peak-hours";

export async function preparePeakOg(data: PeakData, selection: PeakSelection, height: 600 | 800) {
  const compact = height === 600;
  const image = await loadAvatar(data.profile?.pfp_url);
  const name = peakActor(data.profile);
  const { slots, levels, hours, days, best, total } = peakSummary(data.counts, selection.type);
  const peakDay = days.indexOf(Math.max(...days));
  const peakHour = hours.indexOf(Math.max(...hours));
  const stats =
    best === null
      ? []
      : ([
          ["Peak slot", weekdays[Math.floor(best / 24)].slice(0, 3) + " · " + hour(best % 24) + ":00", slots[best]],
          ["Busiest day", weekdays[peakDay], days[peakDay]],
          ["Hour across all days", hour(peakHour) + ":00 UTC", hours[peakHour]],
        ] as const);
  const date = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
  const lime = "#d6ff3f",
    muted = "#b6a7c8";
  const step = compact ? 32 : 44;
  const top = compact ? 156 : 210;
  const label = peakTypes[selection.type];
  return (
    <div
      style={{
        display: "flex",
        width: 1200,
        height,
        background: "#0d0b12",
        fontFamily: "FaralyticsSans",
        color: "#f3eff9",
      }}
    >
      <div
        style={{
          position: "absolute",
          display: "flex",
          left: 54,
          right: 54,
          top: compact ? 18 : 30,
          alignItems: "center",
          justifyContent: "space-between",
          height: 48,
        }}
      >
        <OgLogo />
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 14,
            fontWeight: 700,
            color: "#c6a8ff",
            fontSize: name.length > 30 ? 19 : 28,
          }}
        >
          {name}
          {image && (
            <img
              src={"data:image/png;base64," + image.toString("base64")}
              width={48}
              height={48}
              style={{ borderRadius: 24, border: "2px solid #a580eb" }}
              alt=""
            />
          )}
        </div>
      </div>
      <div
        style={{
          position: "absolute",
          display: "flex",
          left: 54,
          right: 54,
          top: compact ? 71 : 99,
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <div style={{ display: "flex", fontSize: compact ? 38 : 48, fontWeight: 900, letterSpacing: -1 }}>
          {best === null ? "Peak Hours" : weekdays[Math.floor(best / 24)] + " · "}
          <span style={{ color: lime }}>{best === null ? "." : hour(best % 24) + ":00 UTC"}</span>
        </div>
        <div style={{ display: "flex", gap: 12, alignItems: "center", fontSize: 22, color: muted }}>
          {label}
          <span style={{ color: "#f3eff9", fontSize: compact ? 30 : 38, fontWeight: 900 }}>
            {total.toLocaleString("en-US")}
          </span>
        </div>
      </div>
      <div
        style={{
          display: "flex",
          position: "absolute",
          left: 54,
          top: compact ? 121 : 165,
          fontSize: 19,
          color: muted,
        }}
      >
        {"Peak Hours  ·  " +
          peakPeriodLabel(selection.period) +
          "   ·   " +
          date.formatRange(utcDate(data.start), utcDate(data.end)) +
          " UTC"}
      </div>
      <div style={{ display: "flex", position: "absolute", left: 54, top, width: 1092, flexDirection: "column" }}>
        <div style={{ display: "flex", height: 32, fontSize: 16, color: muted }}>
          <span style={{ width: 62 }}>UTC</span>
          {hours.map((_, h) => (
            <div
              key={h}
              style={{
                display: "flex",
                width: 43,
                justifyContent: "center",
                paddingRight: 5,
                color: best !== null && h === best % 24 ? lime : muted,
              }}
            >
              {hour(h)}
            </div>
          ))}
        </div>
        {weekdays.map((day, d) => (
          <div key={day} style={{ display: "flex", height: step, alignItems: "center" }}>
            <span
              style={{ width: 62, fontSize: 18, color: best !== null && Math.floor(best / 24) === d ? lime : muted }}
            >
              {day.slice(0, 3)}
            </span>
            {levels.slice(d * 24, d * 24 + 24).map((level, i) => (
              <div
                key={i}
                style={{ width: 38, height: step - 5, marginRight: 5, borderRadius: 5, background: peakColors[level] }}
              />
            ))}
          </div>
        ))}
      </div>
      <div
        style={{
          position: "absolute",
          top: compact ? 430 : 581,
          left: 54,
          width: 1092,
          height: compact ? 104 : 134,
          display: "flex",
          gap: 15,
        }}
      >
        {stats.map(([title, value, count], i) => (
          <div
            key={title}
            style={{
              display: "flex",
              width: 354,
              height: "100%",
              border: "1px solid #392d4a",
              borderRadius: 16,
              background: i === 0 ? "#211832" : "#18131f",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              gap: compact ? 3 : 7,
            }}
          >
            <span style={{ fontSize: 17, color: muted }}>{title}</span>
            <span style={{ fontSize: compact ? 28 : 34, fontWeight: 900, color: i === 0 ? lime : "#f3eff9" }}>
              {value}
            </span>
            <span style={{ fontSize: 18, fontWeight: 700, color: "#c5acef" }}>
              {count.toLocaleString("en-US") + " total"}
            </span>
          </div>
        ))}
        {best === null && <span style={{ fontSize: 24, color: muted }}>No matching activity in this period</span>}
      </div>
      <div
        style={{
          position: "absolute",
          left: 54,
          right: 54,
          bottom: compact ? 22 : 34,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          fontSize: 16,
          color: muted,
        }}
      >
        <span>Partial history · UTC</span>
        <div style={{ display: "flex", gap: 5, alignItems: "center" }}>
          Less{" "}
          {peakColors.map((color) => (
            <div key={color} style={{ background: color, width: 16, height: 16, borderRadius: 3 }} />
          ))}{" "}
          Peak
        </div>
        <span>created with viniapp</span>
      </div>
    </div>
  );
}
