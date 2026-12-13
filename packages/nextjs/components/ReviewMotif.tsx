import type { yearReviewSections } from "~~/lib/year-review";

type Chapter = ReturnType<typeof yearReviewSections>[number]["kind"];
const stars = "M0-5Q0 0 5 0Q0 0 0 5Q0 0-5 0Q0 0 0-5";
const motifs = {
  outgoing: (
    <>
      <circle cx="58" cy="33" r="26" fill="#291d46" />
      <circle cx="58" cy="33" r="21" strokeDasharray="1 10" strokeWidth="3" />
      <path className="recap-hand" d="M58 16V33L48 21" stroke="var(--accent)" strokeWidth="3" />
      <circle cx="58" cy="33" r="2" fill="white" />
    </>
  ),
  activity: (
    <g transform="rotate(9 58 33)">
      <rect x="33" y="13" width="50" height="43" rx="7" fill="#f8f4ff" stroke="#291961" />
      <path d="M33 25H83M45 8V17M71 8V17" stroke="#291961" strokeWidth="4" />
      <path d="M47 39L55 46L70 32" stroke="#7145d4" strokeWidth="5" className="recap-check" pathLength="1" />
    </g>
  ),
  responses: (
    <g transform="rotate(-12 58 34)">
      <path d="M29 27 58 8 87 27V55H29Z" fill="#4b3379" />
      <path d="M34 42V19H82V42" fill="#2b1f46" />
      <path
        className="recap-heart"
        d="M58 39C35 26 54 18 58 28C62 18 81 26 58 39Z"
        fill="var(--accent)"
        stroke="none"
      />
      <path d="M29 27 58 44 87 27V55H29Z" fill="#7047ac" />
      <path d="M29 55 51 40M87 55 65 40" />
    </g>
  ),
  connections: (
    <>
      {[-1, 1].map((side) => (
        <g key={side} transform={`translate(${58 + side * 16} 37) rotate(${side * -24})`}>
          <g className={side === -1 ? "recap-glass-left" : "recap-glass-right"}>
            <path d="M-8-22H8Q9 4 0 4Q-9 4-8-22ZM0 4V20M-7 20H7" fill="#48316d" />
            <path d="M-5-12H5Q5 1 0 1Q-5 1-5-12Z" fill="var(--accent)" stroke="none" />
          </g>
        </g>
      ))}
      <path d="M58 4v6M48 6l3 5M68 6l-3 5" stroke="var(--accent)" />
    </>
  ),
  channels: (
    <>
      {[35, 61, 85].map((x, i) => (
        <g key={x} transform={`translate(${x} ${[29, 43, 23][i]})`}>
          <g className="recap-ornament" style={{ animationDelay: i * 0.31 + "s" }}>
            <path d="M0-13V-19M-3-12V-15H3V-12" />
            <circle r="12" fill={i === 1 ? "#8757ce" : "#48316d"} />
            <path d="M-11-2  -5 2 0-2 5 2 11-2" stroke="var(--accent)" />
          </g>
        </g>
      ))}
    </>
  ),
  words: (
    <g className="recap-comet">
      <g transform="rotate(-22 58 32)">
        <path d="M17 24H60M26 32H52M11 40H60" />
        <path d="M74 8 80 24 98 25 84 37 88 54 74 45 59 54 64 37 50 25 68 24Z" fill="#7047ac" />
        <path d={stars} transform="translate(74 32) scale(2)" fill="var(--accent)" stroke="none" />
      </g>
    </g>
  ),
  people: (
    <>
      <path
        className="recap-constellation"
        pathLength="1"
        d="M10 44 26 26 43 31 56 16 72 23 99 17 90 43 72 23"
        strokeOpacity=".7"
      />
      {[
        [10, 44],
        [26, 26],
        [43, 31],
        [56, 16],
        [72, 23],
        [99, 17],
        [90, 43],
      ].map(([x, y], i) => (
        <path
          className="recap-star"
          style={{ animationDelay: i * 0.13 + "s" }}
          key={x}
          d={stars}
          transform={`translate(${x} ${y})`}
          fill="var(--accent)"
          stroke="var(--accent)"
        />
      ))}
    </>
  ),
};

export function ReviewMotif({ kind }: { kind: Chapter }) {
  return (
    <svg
      className="review-motif"
      viewBox="0 0 116 66"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {kind !== "people" && (
        <g fill="var(--accent)" stroke="none">
          <path d={stars} transform="translate(16 17)" />
          <path d={stars} transform="translate(101 47) scale(1.4)" />
          <circle cx="24" cy="51" r="2" />
          <circle cx="99" cy="9" r="2" />
        </g>
      )}
      {motifs[kind]}
    </svg>
  );
}
