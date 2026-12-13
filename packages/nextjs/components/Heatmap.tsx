import { useState } from "react";
import { colorLevel, grid, PURPLES, utcDate } from "~~/lib/activity";
import type { Day } from "~~/lib/activity";

export function Heatmap({
  days,
  peak,
  onSelect,
  onActivate,
  palette = PURPLES,
  label,
}: {
  days: Day[];
  peak: number;
  onSelect?: (day: Day) => void;
  onActivate?: () => void;
  palette?: string[];
  label?: string;
}) {
  const { cells, columns } = grid(days);
  const [cursor, setCursor] = useState("");
  const last = days.findLastIndex((d) => !d.future);
  const active = days.find((d) => d.date === cursor && !d.future)?.date ?? days[last]?.date;
  const size = 15,
    gap = 2,
    step = size + gap;
  const width = 32 + columns * step;
  return (
    <svg
      className="heatmap"
      viewBox={`0 0 ${width} 158`}
      role="group"
      aria-label={`${label ? `${label}: ` : ""}Daily Farcaster activity, Sunday through Saturday. Select a square for details.`}
    >
      {["Mon", "Wed", "Fri"].map((label, index) => (
        <text key={label} x="0" y={46 + index * 34} fill="#938aab" fontSize="10">
          {label}
        </text>
      ))}
      {cells
        .filter(
          (day, index) => utcDate(day.date).getUTCDate() === 1 || (index === 0 && utcDate(day.date).getUTCDate() <= 21),
        )
        .map((day) => (
          <text key={day.date} x={32 + day.column * step} y="13" fill="#a69bb9" fontSize="11">
            {utcDate(day.date).toLocaleDateString("en", { month: "short", timeZone: "UTC" })}
          </text>
        ))}
      {cells.map((day, index) => (
        <rect
          key={day.date}
          x={32 + day.column * step}
          y={26 + day.row * step}
          width={size}
          height={size}
          rx="3"
          fill={day.future ? "#14111c" : palette[colorLevel(day.actions, peak)]}
          opacity={day.future ? 0.5 : 1}
          role={onSelect && !day.future ? "button" : undefined}
          tabIndex={onSelect && !day.future ? (day.date === active ? 0 : -1) : undefined}
          aria-label={`${day.date}: ${day.future ? "future date" : `${day.actions} captured actions`}`}
          onMouseEnter={() => !day.future && onSelect?.(day)}
          onFocus={() => {
            if (!day.future) {
              setCursor(day.date);
              onSelect?.(day);
            }
          }}
          onClick={() => {
            if (!day.future) {
              setCursor(day.date);
              onSelect?.(day);
              onActivate?.();
            }
          }}
          onKeyDown={(event) => {
            const next: Record<string, number> = {
              ArrowLeft: index - 7,
              ArrowRight: index + 7,
              ArrowUp: index - 1,
              ArrowDown: index + 1,
              Home: 0,
              End: last,
            };
            if (onSelect && Object.hasOwn(next, event.key)) {
              event.preventDefault();
              const target =
                event.currentTarget.ownerSVGElement?.querySelectorAll<SVGRectElement>('rect[role="button"]')[
                  Math.max(0, Math.min(last, next[event.key]))
                ];
              target?.focus();
              target?.scrollIntoView({ block: "nearest", inline: "nearest" });
              return;
            }
            if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              if (!day.future) {
                onSelect?.(day);
                onActivate?.();
              }
            }
          }}
        >
          <title>{`${day.date}: ${day.future ? "Future date" : `${day.actions.toLocaleString("en-US")} captured actions`}`}</title>
        </rect>
      ))}
    </svg>
  );
}
