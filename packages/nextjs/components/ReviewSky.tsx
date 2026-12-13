import type { CSSProperties } from "react";
import type { yearReviewSections } from "~~/lib/year-review";

type Chapter = ReturnType<typeof yearReviewSections>[number]["kind"] | "finale" | "intro";
const range = (length: number) => Array.from({ length }, (_, i) => i);

function Pattern({ kind }: { kind: Chapter }) {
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
          <g className="sky-trace">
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
          <ellipse className="sky-trace" cx="200" cy="320" rx="304" ry="176" />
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
              <circle r="3" fill="currentColor" />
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

export function ReviewSky({ kind, seed }: { kind: Chapter; seed: number }) {
  const finale = kind === "finale" || kind === "intro";
  return (
    <div className="review-sky" aria-hidden="true">
      <svg viewBox="0 0 400 640" preserveAspectRatio="none" stroke="currentColor" fill="none" strokeWidth="0.85">
        <Pattern kind={kind} />
      </svg>
      {range(finale ? 26 : 14).map((i) => {
        const hash = Math.imul(seed + i + 1, 2654435761) >>> 0;
        return (
          <i
            key={i}
            style={
              {
                left: (hash % 97) + 1 + "%",
                top: ((hash >>> 10) % 94) + 3 + "%",
                "--drift": ((hash >>> 16) % 38) - 19 + "px",
                "--size": (i % 4 === 0 ? 12 : 3 + (i % 4)) + "px",
                animationDelay: -(hash % 5400) + "ms",
              } as CSSProperties
            }
          />
        );
      })}
    </div>
  );
}
