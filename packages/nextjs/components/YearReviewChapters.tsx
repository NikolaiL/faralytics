import { YearReviewFireworks } from "~~/components/YearReviewFireworks";
import { calendarColors } from "~~/lib/review-theme";
import { AvatarImage } from "~~/components/AvatarImage";
import { NumberText } from "~~/components/NumberText";
import type { CalendarSelection } from "~~/lib/review-selection";
import { useRef } from "react";
import { colorLevel } from "~~/lib/activity";
import { monthNames, reviewCalendar, calendarLabels, type CalendarFilter } from "~~/lib/review-charts";
import { activeDayPercent, reviewRankLabel, type ReviewResult, type YearReview } from "~~/lib/year-review";

const number = (n: number) => n.toLocaleString("en-US");

export function ReviewCalendar({
  data,
  selection,
  onExport,
  previewOnly,
  change,
}: {
  data: ReviewResult;
  selection: CalendarSelection;
  onExport: () => void;
  previewOnly: boolean;
  change: (s: CalendarSelection) => void;
}) {
  const zoom = useRef<HTMLDialogElement>(null);
  const { filter, chosen } = selection;
  const setChosen = (index: number | null) => change({ filter, chosen: index });
  if (!data.activity.activeDays)
    return <p className="timeline-empty">No activity recorded for this account in 2026.</p>;
  const { months, busiest, peak, activeDays, longestStreak, total: yearTotal } = reviewCalendar(data, filter);
  const [label, singular, plural] = calendarLabels[filter];
  const unit = (value: number) => (value === 1 ? singular : plural);
  const filters = (Object.keys(calendarLabels) as CalendarFilter[]).filter(
    (key) => key === "all" || key === filter || data.dailyByType?.[key].some(Boolean),
  );
  const selected = chosen ?? busiest;
  const current = months[selected];
  const rating = filter === "all" ? data.ratings?.["Active days"] : undefined;
  return (
    <figure className="review-calendar">
      <figcaption>
        <span>
          Active days{" "}
          <NumberText>{activeDayPercent({ activity: { ...data.activity, activeDays }, end: data.end })}</NumberText>
          {rating && (
            <strong className="review-inline-rank" aria-label={`Active days rank ${number(rating.rank)}`}>
              {reviewRankLabel(rating)}
            </strong>
          )}
        </span>
        <span>
          Longest streak <NumberText>{number(longestStreak)}</NumberText> {longestStreak === 1 ? "day" : "days"}
        </span>
      </figcaption>
      <div className="recap-key">
        {data.dailyByType ? (
          <select
            aria-label="Calendar action type"
            value={filter}
            onChange={(event) => change({ filter: event.target.value as CalendarFilter, chosen })}
          >
            {filters.map((key) => (
              <option key={key} value={key}>
                {calendarLabels[key][0]}
              </option>
            ))}
          </select>
        ) : (
          <b>All actions</b>
        )}
        <span>
          Less{" "}
          {calendarColors.map((color) => (
            <i key={color} style={{ background: color }} />
          ))}{" "}
          More
        </span>
      </div>
      <div className="recap-year" role="group" aria-label={`${label} by month, weeks start on Sunday`}>
        {months.map(({ days, offset, total, activeDays, elapsedDays }, index) => (
          <button
            type="button"
            key={index}
            aria-pressed={index === selected}
            disabled={!elapsedDays}
            aria-label={
              monthNames[index] +
              (elapsedDays
                ? `, ${number(total)} ${unit(total)}, ${activeDays} of ${elapsedDays} days active`
                : ", outside review")
            }
            onClick={() => {
              setChosen(index);
              zoom.current?.showModal();
            }}
            style={{ animationDelay: index * 55 + "ms" }}
          >
            <span>
              {monthNames[index]}
              <NumberText>{elapsedDays ? number(total) : "—"}</NumberText>
            </span>
            <svg viewBox="0 0 83 71" aria-hidden="true">
              {days.map(({ date, actions, future }, i) => (
                <rect
                  key={date}
                  x={((offset + i) % 7) * 12 + 0.5}
                  y={Math.floor((offset + i) / 7) * 12 + 0.5}
                  width="10"
                  height="10"
                  rx="2"
                  fill={future ? "none" : calendarColors[colorLevel(actions, peak)]}
                  stroke={future ? "#aba4d7" : "none"}
                >
                  <title>
                    {date} · {future ? "Outside review" : number(actions) + " " + unit(actions)}
                  </title>
                </rect>
              ))}
            </svg>
          </button>
        ))}
      </div>
      <dialog
        className="month-zoom"
        ref={zoom}
        aria-label="Selected month activity"
        onClick={(e) => {
          if (e.target === zoom.current) zoom.current.close();
        }}
      >
        <header>
          <strong>
            {monthNames[selected]} · {label}
          </strong>
          <button type="button" aria-label="Close calendar" onClick={() => zoom.current?.close()}>
            ×
          </button>
        </header>
        <div>
          {["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"].map((day) => (
            <span key={day}>{day}</span>
          ))}
          {current.days.map(({ date, actions, future }, i) => {
            const level = colorLevel(actions, peak);
            return (
              <span
                key={date}
                style={{
                  gridColumn: i === 0 ? current.offset + 1 : undefined,
                  background: future ? "transparent" : calendarColors[level],
                  color: future ? "#9b91ac" : level > 2 ? "white" : "#180e33",
                }}
              >
                {date.slice(8)}
                <b>{future ? "–" : number(actions)}</b>
              </span>
            );
          })}
        </div>
        <p>
          {number(current.total)} {unit(current.total)} · UTC
        </p>
        <button
          className="export-month"
          type="button"
          onClick={() => {
            zoom.current?.close();
            onExport();
          }}
        >
          {previewOnly ? "Share" : "Share & mint"} {monthNames[selected]}
        </button>
      </dialog>
      <div className="recap-month-detail" aria-live="polite" aria-atomic="true">
        {chosen !== null && (
          <button className="reset-month" aria-label="Show full year" type="button" onClick={() => setChosen(null)}>
            Full year ×
          </button>
        )}
        <span>
          <b>
            {monthNames[selected]}
            {current.elapsedDays < current.days.length &&
              (current.elapsedDays === 1 ? " 1" : " 1–" + current.elapsedDays)}
          </b>{" "}
          · <NumberText>{number(current.activeDays)}</NumberText> of{" "}
          <NumberText>{number(current.elapsedDays)}</NumberText> days active
        </span>
        <span>
          {current.peakDate ? (
            <>
              Busiest day · {monthNames[selected]} <NumberText>{String(Number(current.peakDate.slice(8)))}</NumberText>{" "}
              · <NumberText>{number(current.peak)}</NumberText> {unit(current.peak)}
            </>
          ) : (
            `No ${plural} recorded`
          )}
        </span>
      </div>
      <p className="review-cohort">
        {rating ? (
          "Ranked among accounts active on Farcaster in 2026."
        ) : (
          <>
            <NumberText>{number(yearTotal)}</NumberText> {yearTotal === 1 ? singular : label.toLowerCase()} in 2026
          </>
        )}
      </p>
    </figure>
  );
}

export function ReviewChannels({
  channels,
  channelRanks,
}: {
  channels: NonNullable<YearReview["channels"]>;
  channelRanks: YearReview["channelRanks"];
}) {
  const { count, posts, top, main, unknown, other } = channels;
  if (!posts && !main && !unknown) return <p className="timeline-empty">No original posts recorded in 2026.</p>;
  return (
    <div className="review-channels">
      <div className="review-channel-total">
        <YearReviewFireworks width={230} height={149} variant={2} />
        <strong className="numeric-value">{number(posts)}</strong>
        <span>
          {posts === 1 ? "original post" : "original posts"} in <NumberText>{number(count)}</NumberText>{" "}
          {count === 1 ? "channel" : "channels"}
        </span>
      </div>
      {top.length ? (
        <div>
          <h3>Original posts by channel</h3>
          <p className="channel-rank-key"># = my 2026 posting rank in each channel</p>
          <ol>
            {top.map(({ id, imageUrl, posts }) => (
              <li key={id}>
                <a href={`https://farcaster.xyz/~/channel/${encodeURIComponent(id)}`} target="_blank" rel="noreferrer">
                  <span className="result-avatar" aria-hidden="true">
                    {id[0].toUpperCase()}
                    <AvatarImage source={imageUrl} size={44} />
                  </span>
                  <span>
                    /{id}
                    {channelRanks?.[id] && (
                      <strong className="review-inline-rank" aria-label={`Rank ${number(channelRanks[id])} in /${id}`}>
                        #{number(channelRanks[id])}
                      </strong>
                    )}
                  </span>
                  <strong className="numeric-value">{number(posts)}</strong>
                  <span className="review-channel-track">
                    <i style={{ width: (posts / top[0].posts) * 100 + "%" }} />
                  </span>
                </a>
              </li>
            ))}
          </ol>
          {!!other && (
            <p>
              Other channels · <NumberText>{number(other)}</NumberText> {other === 1 ? "post" : "posts"}
            </p>
          )}
        </div>
      ) : (
        <p className="timeline-empty">No original posts matched a listed channel.</p>
      )}
    </div>
  );
}

export function ReviewPeers({ mutual }: Pick<YearReview, "mutual">) {
  if (!mutual.length) return <p className="timeline-empty">No mutual interactions captured this year.</p>;
  const max = Math.max(...mutual.map((person) => Math.max(person.sent, person.received)), 1);
  return (
    <ol className="year-review-people">
      {mutual.map(({ profile, sent, received, mutual }, index) => (
        <li key={profile.fid}>
          <a href={`https://farcaster.xyz/~/profiles/${profile.fid}`} target="_blank" rel="noreferrer">
            <span className="year-review-person-rank" aria-hidden="true">
              {String(index + 1).padStart(2, "0")}
            </span>
            <span className="result-avatar" aria-hidden="true">
              {(profile.username ?? "FC").slice(0, 2).toUpperCase()}
              <AvatarImage source={profile.pfp_url} size={index ? 48 : 120} />
            </span>
            <span className="year-review-person-name">
              <strong>{profile.username ? `@${profile.username}` : `FID ${profile.fid}`}</strong>
              <small>
                <span className="peer-sent">
                  <NumberText>{number(sent)}</NumberText> sent
                </span>{" "}
                ·{" "}
                <span className="peer-received">
                  <NumberText>{number(received)}</NumberText> received
                </span>
              </small>
              <span className="peer-bars" aria-hidden="true">
                <i className="peer-sent" style={{ width: (sent / max) * 100 + "%" }} />
                <i className="peer-received" style={{ width: (received / max) * 100 + "%" }} />
              </span>
            </span>
            <span className="year-review-person-score">
              <NumberText>{number(mutual)}</NumberText>
              <small>mutual</small>
            </span>
          </a>
        </li>
      ))}
    </ol>
  );
}
