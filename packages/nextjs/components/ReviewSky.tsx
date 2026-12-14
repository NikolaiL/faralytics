import type { CSSProperties } from "react";
import { chapters, type Chapter as ContentChapter } from "~~/lib/review-selection";
import { chapterThemes } from "~~/lib/review-theme";

type Chapter = ContentChapter | "finale" | "intro";
const range = (length: number) => Array.from({ length }, (_, i) => i);

function pattern(kind: Chapter, stroke = "currentColor", spark?: string) {
  const trace = spark
    ? { stroke: spark, strokeWidth: 3, strokeDasharray: "32 420", strokeLinecap: "round" as const }
    : {};

  switch (kind) {
    case "outgoing":
      return (
        <g className="sky-horizon">
          {range(21).map((i) => (
            <path key={i} d={`M${180 + i * 7} 410 L${-440 + i * 68} 666`} />
          ))}
          {range(12).map((i) => (
            <path key={i} d={`M-5 ${410 + 1.85 * i * i} H405`} />
          ))}
        </g>
      );
    case "activity":
      return (
        <g transform="rotate(-22 200 320)">
          {range(18).map((i) => (
            <rect key={i} x={-240 + i * 30} y={-310 + i * 30} width="535" height="535" rx="96" />
          ))}
        </g>
      );
    case "responses":
      return (
        <g className="sky-pulse">
          {range(12).map((i) => (
            <path
              key={i}
              strokeWidth={spark ? 0.85 / (0.5 + i * 0.29) : undefined}
              transform={`translate(346 52) scale(${0.5 + i * 0.29}) rotate(18)`}
              d="M0 67C-124 -18 -42 -82 0 -34C42 -82 124 -18 0 67Z"
            />
          ))}
        </g>
      );
    case "connections":
      return (
        <g>
          {range(10).map((i) => (
            <path key={i} d={`M-40 ${20 + i * 13} C420 ${260 + i * 14} -80 ${448 - i * 14} 445 ${660 - i * 15}`} />
          ))}
          <g className="sky-trace" {...trace}>
            <path d="M-40 20 C420 260 -80 448 445 660" />
            <path d="M-40 137 C420 386 -80 322 445 525" />
          </g>
        </g>
      );
    case "channels":
      return (
        <g className="sky-waves">
          {range(17).map((i) => (
            <path key={i} d={`M-60 ${470 + i * 13} Q70 ${600 - i * 6} 180 ${485 + i * 5} T470 ${430 + i * 13}`} />
          ))}
        </g>
      );
    case "words":
      return (
        <g transform="rotate(-28 200 320)">
          {range(7).map((i) => (
            <ellipse key={i} cx="200" cy="320" rx={256 + i * 24} ry={128 + i * 24} />
          ))}
          <ellipse className="sky-trace" {...trace} cx="200" cy="320" rx="304" ry="176" />
        </g>
      );
    case "people":
      return (
        <g>
          <path d="M-10 136 75 28 145 76 246 14 348 84 419 31M-40 455 70 562 171 514 290 630 378 532 420 550" />
          {[
            [75, 28],
            [145, 76],
            [246, 14],
            [348, 84],
            [70, 562],
            [171, 514],
            [378, 532],
          ].map(([x, y]) => (
            <g key={x} transform={`translate(${x} ${y})`}>
              <circle r="3" fill={stroke} />
              <circle r="10" />
            </g>
          ))}
        </g>
      );
    default:
      return (
        <g className="sky-rays">
          {range(36).map((i) => (
            <path
              key={i}
              transform={`rotate(${i * 10} 200 195)`}
              d={`M200 ${220 + (i % 3) * 24} V730`}
              strokeWidth={i % 2 ? 1 : 4}
            />
          ))}
        </g>
      );
  }
}

function skyPoints(seed: number, count: number) {
  return range(count).map((i) => {
    const hash = Math.imul(seed + i + 1, 2654435761) >>> 0;
    return { hash, x: (hash % 97) + 1, y: ((hash >>> 10) % 94) + 3, size: i % 4 === 0 ? 12 : 3 + (i % 4) };
  });
}

// Static counterpart of the animated web sky. Match CSS farthest-corner
// ellipse radii in the SVG's normalized object bounding box.
export function ChapterSky({ kind, fid, height }: { kind: ContentChapter; fid: string; height: number }) {
  const {
    origin: [x, y],
    wash,
    paper,
    spark,
    lilac,
  } = chapterThemes[kind];
  const rx = (Math.SQRT2 * Math.max(x, 100 - x)) / 100;
  const ry = (Math.SQRT2 * Math.max(y, 100 - y)) / 100;
  const seed = Number(fid.slice(-7)) + chapters.indexOf(kind);
  return (
    <svg width={1200} height={height} style={{ position: "absolute", top: 0, left: 0 }} viewBox={`0 0 1200 ${height}`}>
      <defs>
        <radialGradient
          id="chapterWash"
          cx="0"
          cy="0"
          r="1"
          gradientTransform={`translate(${x / 100} ${y / 100}) scale(${rx} ${ry})`}
        >
          <stop offset="0%" stopColor={wash} />
          <stop offset="85%" stopColor={paper} />
        </radialGradient>
      </defs>
      <rect width="1200" height={height} fill="url(#chapterWash)" />
      <g opacity={kind === "outgoing" ? 0.56 : 1}>
        <g
          transform={`scale(3 ${height / 640})`}
          stroke={lilac}
          strokeWidth="0.85"
          fill="none"
          opacity={kind === "outgoing" ? 0.084 : 0.14}
        >
          {pattern(kind, lilac, spark)}
        </g>
        {skyPoints(seed, 14).map(({ x, y, size }, i) => (
          <g key={i} transform={`translate(${x * 12} ${(y * height) / 100})`} opacity="0.3">
            {i % 4 === 0 ? (
              <path fill={spark} d="M0 -10L2 -2 10 0 2 2 0 10 -2 2 -10 0 -2 -2Z" />
            ) : (
              <circle fill={lilac} r={size * 0.75} />
            )}
          </g>
        ))}
      </g>
    </svg>
  );
}

export function ReviewSky({ kind, seed }: { kind: Chapter; seed: number }) {
  const finale = kind === "finale" || kind === "intro";
  return (
    <div className="review-sky" aria-hidden="true">
      <svg viewBox="0 0 400 640" preserveAspectRatio="none" stroke="currentColor" fill="none" strokeWidth="0.85">
        {pattern(kind)}
      </svg>
      {skyPoints(seed, finale ? 26 : 14).map(({ hash, x, y, size }, i) => {
        return (
          <i
            key={i}
            style={
              {
                left: x + "%",
                top: y + "%",
                "--drift": ((hash >>> 16) % 38) - 19 + "px",
                "--size": size + "px",
                animationDelay: -(hash % 5400) + "ms",
              } as CSSProperties
            }
          />
        );
      })}
    </div>
  );
}
