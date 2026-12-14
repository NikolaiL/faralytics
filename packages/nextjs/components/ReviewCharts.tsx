import { useEffect, useRef, useState, type CSSProperties } from "react";
import { ReviewConnectionList } from "~~/components/ReviewConnectionList";
import { connectionKinds } from "~~/lib/review-connections";
import { responseColors } from "~~/lib/review-theme";
import NumberFlow from "@number-flow/react";
import {
  clockAngle,
  clockViews,
  clockLabel,
  type ClockView,
  monthNames as months,
  clockSeries,
  responseMix,
  sentMetrics,
} from "~~/lib/review-charts";
import { reviewRankLabel, type ReviewResult, type YearReview } from "~~/lib/year-review";

import { sentLabels, receivedLabels, receivedMetrics, type ClockSelection } from "~~/lib/review-selection";
const format = (n: number) => n.toLocaleString("en-US");
const percent = (n: number) =>
  n > 0 && n < 0.001
    ? "<0.1%"
    : n < 1 && n > 0.999
      ? ">99.9%"
      : n.toLocaleString("en-US", { style: "percent", maximumFractionDigits: 1 });

function Rank({ data, label }: { data: YearReview; label: string }) {
  const rank = data.ratings?.[label];
  return rank ? (
    <span
      className="year-review-rating"
      title="Rank among active Farcaster accounts in 2026"
      aria-label={`Rank ${format(rank.rank)} among active Farcaster accounts in 2026`}
    >
      {reviewRankLabel(rank)}
    </span>
  ) : null;
}

function Count({ value }: { value: number }) {
  const [entered, setEntered] = useState(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setEntered(true));
    return () => cancelAnimationFrame(frame);
  }, []);
  return <NumberFlow className="numeric-value" value={entered ? value : 0} locales="en-US" />;
}

const nouns = { people: "person", casts: "post", replies: "reply", recasts: "recast", likes: "like" };
const plurals = { people: "people", casts: "posts", replies: "replies", recasts: "recasts", likes: "likes" };

// Full angular hit areas make the short and empty spokes selectable too.
function clockSector(count: number) {
  const x = Math.sin(Math.PI / count),
    y = Math.cos(Math.PI / count);
  return `M${-63 * x} ${-63 * y} L${-202 * x} ${-202 * y} A202 202 0 0 1 ${202 * x} ${-202 * y} L${63 * x} ${-63 * y} A63 63 0 0 0 ${-63 * x} ${-63 * y}Z`;
}

type Controls = { selection: ClockSelection; change: (s: ClockSelection) => void };
export function ReviewClock({ data, ...controls }: { data: ReviewResult } & Controls) {
  return (
    <ActivityClock
      {...controls}
      data={data}
      metrics={sentMetrics}
      labels={sentLabels}
      totals={data.activity}
      buckets={{ Month: data.months, Hour: data.hours, Weekday: data.weekdays }}
    />
  );
}

export function ReviewResponses({ data, ...controls }: { data: ReviewResult } & Controls) {
  if (!data.responseClock) return <ResponseMix data={data} />;
  return (
    <ActivityClock
      {...controls}
      data={data}
      metrics={receivedMetrics}
      labels={receivedLabels}
      totals={data.received}
      buckets={data.responseClock}
      incoming
    />
  );
}

function ActivityClock<K extends keyof typeof nouns>({
  data,
  metrics,
  labels,
  totals,
  buckets,
  selection,
  change,
  incoming = false,
}: {
  data: ReviewResult;
  metrics: readonly K[];
  labels: Record<K, string>;
  totals: Record<K, number>;
  buckets: Record<ClockView, Record<K, number>[] | undefined>;
  incoming?: boolean;
} & Controls) {
  const { view, mix, chosen } = selection;
  const metric = selection.metric as K;
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const setChosen = (i: number) => change({ ...selection, chosen: i });
  const { values, peak, max, partial } = clockSeries(buckets[view] ?? [], metric, data.end, view);
  const selected = chosen ?? peak ?? 0;
  const count = values[selected];
  const ties = values.flatMap((value, i) => (value === max ? [i] : []));
  const hour = view === "Hour";
  const month = view === "Month";
  const slots = month ? 12 : hour ? 24 : 7;
  const sector = clockSector(slots);
  const last = values.length - 1;
  const days = Number(data.end.slice(8));
  const label = (index: number) => clockLabel(view, index);
  const noun = count === 1 ? nouns[metric] : plurals[metric];
  const peakLabel =
    ties.length <= 2
      ? ties.map(label).join(" & ").replace(" UTC & ", " & ")
      : label(ties[0]) + " +" + (ties.length - 1);
  const cells = hour ? 9 : month ? 7 : 6;
  const pitch = 98 / cells;
  const size = pitch - 2;
  return (
    <div className="recap-monthly" data-mix={mix}>
      {!mix && (
        <div role="group" aria-label={incoming ? "Response type" : "Action type"} className="recap-metrics">
          {metrics.map((key) => (
            <button
              type="button"
              key={key}
              style={{ "--fit": 120 / format(totals[key]).length + "cqw" } as CSSProperties}
              title={incoming ? labels[key] : undefined}
              aria-pressed={key === metric}
              onClick={() => {
                change({ ...selection, chosen: null, metric: key });
              }}
              disabled={!values.length}
            >
              <span>
                {incoming ? labels[key].replace(" received", "").replace("Distinct people", "People") : labels[key]}
              </span>
              <Count value={totals[key]} />
              <Rank data={data} label={labels[key]} />
            </button>
          ))}
        </div>
      )}
      {values.length > 0 && (
        <>
          <div className="recap-views" role="group" aria-label="Group actions by">
            {clockViews.map((mode) => (
              <button
                type="button"
                key={mode}
                aria-pressed={!mix && mode === view}
                disabled={!buckets[mode]?.length}
                onClick={() => {
                  change({ ...selection, chosen: null, view: mode, mix: false });
                }}
              >
                {mode}
              </button>
            ))}
            {incoming && (
              <button type="button" aria-pressed={mix} onClick={() => change({ ...selection, mix: true })}>
                Mix
              </button>
            )}
          </div>
          {mix ? (
            <ResponseMix data={data} />
          ) : (
            <>
              <figure className="recap-dial">
                <svg
                  viewBox="-208 -204 416 408"
                  onTouchStart={(event) => {
                    const touch = event.touches[0];
                    touchStart.current = event.touches.length === 1 ? { x: touch.clientX, y: touch.clientY } : null;
                  }}
                  onTouchEnd={(event) => {
                    const start = touchStart.current;
                    touchStart.current = null;
                    const touch = event.changedTouches[0];
                    if (!start || !touch || Math.hypot(start.x - touch.clientX, start.y - touch.clientY) > 12) return;
                    // Browser touch adjustment can snap a tap to an adjacent narrow SVG sector.
                    // Resolve the exact point and suppress the synthetic click for taps only.
                    const target = document.elementFromPoint(touch.clientX, touch.clientY)?.closest("[data-slot]");
                    if (!target || !event.currentTarget.contains(target)) return;
                    event.preventDefault();
                    const index = Number(target.getAttribute("data-slot"));
                    if (index <= last) setChosen(index);
                  }}
                  role="group"
                  aria-label={labels[metric] + " by " + view.toLowerCase() + " in UTC"}
                >
                  <circle
                    r="63"
                    fill={incoming ? "#ffeddf" : "#160e27"}
                    stroke={incoming ? "#84204a66" : "#a180ee70"}
                    strokeWidth="1.5"
                  />
                  <circle r="171" fill="none" stroke={incoming ? "#84204a77" : "#af97ff77"} strokeDasharray="1 6" />
                  {Array.from({ length: slots }, (_, i) => {
                    const angle = clockAngle(i, view);
                    const n = values[i];
                    const future = i > last;
                    const active = i === selected;
                    const length = max && !future ? (n / max) * cells : 0;
                    const description = future
                      ? label(i) + " · Outside review"
                      : `${label(i)} · ${format(n)} ${n === 1 ? nouns[metric] : plurals[metric]}`;
                    const tick = hour ? label(i).slice(0, 2) : label(i).slice(0, 3);
                    const showTick = !hour || i % 2 === 0 || active || (n === max && max > 0 && ties.length <= 2);
                    return (
                      <g
                        key={view + i}
                        transform={`rotate(${angle})`}
                        className="recap-hour"
                        data-slot={i}
                        data-peak={n === max && max > 0}
                        role="button"
                        tabIndex={future ? -1 : 0}
                        aria-disabled={future}
                        aria-label={description}
                        aria-pressed={active}
                        onFocus={() => !future && setChosen(i)}
                        onClick={() => !future && setChosen(i)}
                        onKeyDown={(event) => {
                          if (!future && (event.key === "Enter" || event.key === " ")) {
                            event.preventDefault();
                            setChosen(i);
                          }
                        }}
                      >
                        <title>{description}</title>
                        <g
                          className="recap-clock-bar"
                          key={metric}
                          style={{ animationDelay: i * (hour ? 18 : 30) + "ms" }}
                        >
                          {Array.from({ length: cells }, (_, cell) => {
                            const amount = Math.min(1, Math.max(0, length - cell));
                            const y = -69 - pitch * cell;
                            return (
                              <g key={cell}>
                                <rect
                                  x={-size / 2}
                                  y={y - size}
                                  width={size}
                                  height={size}
                                  rx="2.2"
                                  fill={incoming ? "#7b124b18" : "#ffffff0e"}
                                />
                                {amount > 0 && (
                                  <rect
                                    x={-size / 2}
                                    y={y - size * amount}
                                    width={size}
                                    height={size * amount}
                                    rx="2.2"
                                    fill="currentColor"
                                    opacity={0.65 + (0.35 * cell) / (cells - 1)}
                                  />
                                )}
                              </g>
                            );
                          })}
                        </g>
                        {active && <path d="M-5 -61L0 -67L5 -61Z" fill="currentColor" />}
                        {showTick && (
                          <text
                            transform={`translate(0 -187) rotate(${-angle})`}
                            textAnchor="middle"
                            y="5"
                            fill="currentColor"
                          >
                            {tick}
                          </text>
                        )}
                        <path className="recap-hit" d={sector} fill="transparent" />
                      </g>
                    );
                  })}
                </svg>
                <figcaption aria-live="polite" aria-atomic="true">
                  <span>{label(selected)}</span>
                  <strong style={{ fontSize: `min(9cqw,${38 / format(count).length}cqw)` }}>
                    <Count value={count} />
                  </strong>
                  <span>{noun}</span>
                </figcaption>
              </figure>
              <div className="recap-peak">
                <span>
                  {ties.length > 1 && max > 0 ? "Peak " + view.toLowerCase() + "s" : "Peak " + view.toLowerCase()}
                </span>
                <b>{max ? peakLabel : "No activity"}</b>
              </div>
              <small className="recap-cutoff">
                {metric === "people"
                  ? partial
                    ? `Unique people per month · ${months[last]} 1–${days} UTC`
                    : `Unique people per ${view.toLowerCase()} · UTC`
                  : partial
                    ? `${months[last]} includes ${days} complete UTC ${days === 1 ? "day" : "days"}.`
                    : hour
                      ? "Hourly totals across all days · UTC"
                      : month
                        ? "Monthly totals · UTC"
                        : "Weekday totals across all weeks · UTC"}
              </small>
            </>
          )}
        </>
      )}
    </div>
  );
}

function ResponseMix({ data }: { data: YearReview }) {
  const { slices, total } = responseMix(data.received);
  const colors = responseColors;
  return (
    <div className="recap-responses">
      <div className="recap-ring">
        <svg viewBox="0 0 120 120" aria-hidden="true">
          <circle cx="60" cy="60" r="51" fill="none" stroke="#61134718" strokeWidth="14" />
          {slices.map(
            ({ label, offset, fraction }, i) =>
              fraction > 0 && (
                <circle
                  key={label}
                  cx="60"
                  cy="60"
                  r="51"
                  transform="rotate(-90 60 60)"
                  pathLength="1"
                  fill="none"
                  stroke={colors[i]}
                  strokeWidth="14"
                  className="recap-arc"
                  strokeDasharray={`${fraction} ${1 - fraction}`}
                  strokeDashoffset={-offset}
                  style={
                    {
                      "--share": fraction,
                      animationDelay: offset * 0.95 + "s",
                      animationDuration: fraction * 0.95 + "s",
                    } as CSSProperties
                  }
                />
              ),
          )}
        </svg>
        <div>
          <strong style={{ fontSize: `min(17cqw, ${91 / format(total).length}cqw)` }}>
            <Count value={total} />
          </strong>
          <span>Responses</span>
        </div>
      </div>
      <div className="recap-mix">
        {slices.map(({ label, count, fraction }, i) => (
          <div key={label}>
            <span>
              <i style={{ background: colors[i] }} />
              {label.split(" ")[0]}
            </span>
            <strong>
              <Count value={count} />
            </strong>
            <span>{total ? percent(fraction) : "—"}</span>
            <Rank label={label} data={data} />
          </div>
        ))}
        <div>
          <span>Distinct people</span>
          <strong>
            <Count value={data.received.people} />
          </strong>
          <Rank label="Distinct people" data={data} />
        </div>
      </div>
    </div>
  );
}

export function ReviewConnections({ data, stats }: { data: YearReview; stats: [string, number][] }) {
  const [opened, setOpened] = useState<number | null>(null);
  const max = Math.max(...stats.map(([, value]) => value), 1);
  return (
    <div className="review-connections recap-pairs">
      {["From me", "To me"].map((direction, i) => (
        <div key={direction}>
          <h3>{direction}</h3>
          <dl>
            {stats.slice(i * 2, i * 2 + 2).map(([label, count], j) => (
              <div key={label}>
                <dt>
                  {label}
                  <Rank label={label} data={data} />
                </dt>
                <dd>
                  <button
                    className="review-count"
                    type="button"
                    aria-haspopup="dialog"
                    aria-label={label + ", " + format(count)}
                    onClick={() => setOpened(i * 2 + j)}
                  >
                    <Count value={count} />
                    <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
                      <path
                        d="m5 2 6 6-6 6"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </button>
                </dd>
                <dd className="recap-rail" aria-hidden="true">
                  <i style={{ width: (count / max) * 100 + "%", animationDelay: (i * 2 + j) * 0.12 + "s" }} />
                </dd>
              </div>
            ))}
          </dl>
        </div>
      ))}
      <p>Tap a count to see each person’s latest follow or unfollow.</p>
      {opened !== null && (
        <ReviewConnectionList
          key={data.profile.fid + ":" + opened}
          fid={data.profile.fid}
          end={data.end}
          kind={connectionKinds[opened]}
          title={stats[opened][0]}
          total={stats[opened][1]}
          onClose={() => setOpened(null)}
        />
      )}
    </div>
  );
}
