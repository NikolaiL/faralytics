import { PURPLES } from "~~/lib/activity";
import { LOGO_PIXELS } from "~~/lib/brand";

const arrowPixels = LOGO_PIXELS.filter(([, , level]) => level > 0);

export function OgLogo({ monochrome }: { monochrome?: string } = {}) {
  const pixels = monochrome ? arrowPixels : LOGO_PIXELS;
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 12,
        fontSize: 27,
        fontWeight: 700,
        color: monochrome ?? "#d6ff3f",
      }}
    >
      <svg width={30} height={30} viewBox="0 0 294 294">
        {pixels.map(([x, y, level], i) => (
          <rect key={i} x={x * 60} y={y * 60} width={54} height={54} rx={9} fill={monochrome ?? PURPLES[level]} />
        ))}
      </svg>
      <div style={{ display: "flex" }}>faralytics.</div>
    </div>
  );
}
