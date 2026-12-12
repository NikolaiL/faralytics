import { AvatarImage } from "~~/components/AvatarImage";
import { NumberText } from "~~/components/NumberText";
import { colorLevel, fillDays, grid, PURPLES, utcDate } from "~~/lib/activity";
import {
  activeDayPercent,
  reviewRankLabel,
  yearReviewStart,
  yearReviewYear,
  type YearReview,
} from "~~/lib/year-review";

const number = (n: number) => n.toLocaleString("en-US");

export function ReviewCalendar({ data }: { data: YearReview }) {
  if (!data.activity.activeDays)
    return <p className="timeline-empty">No activity recorded for this account in 2026.</p>;
  const { cells, columns } = grid(fillDays(data.days, yearReviewStart, yearReviewYear + "-12-31", data.end));
  const split = cells.findIndex((day) => day.date.endsWith("-07-01"));
  const peak = Math.max(...cells.map((day) => day.actions));
  return (
    <figure className="review-calendar">
      <figcaption>
        <span className="review-calendar-stats">
          <span>
            Active on <NumberText>{activeDayPercent(data)}</NumberText> of{" "}
            {data.end.endsWith("12-31") ? "days" : "days so far"}
            {data.ratings?.["Active days"] && (
              <strong className="review-inline-rank">{reviewRankLabel(data.ratings["Active days"])}</strong>
            )}
          </span>
          <span>
            Longest streak <NumberText>{number(data.activity.longestStreak)}</NumberText>{" "}
            {data.activity.longestStreak === 1 ? "day" : "days"}
          </span>
        </span>
        <span>
          Less{" "}
          {PURPLES.map((color) => (
            <i key={color} style={{ background: color }} />
          ))}{" "}
          More
        </span>
      </figcaption>
      <div
        className="review-grid"
        role="img"
        aria-label={`Daily activity in 2026, up to ${number(peak)} actions per day`}
      >
        {[cells.slice(0, split), cells.slice(split)].map((half) => {
          const first = half[0].column;
          const width = half.at(-1)!.column - first + 1;
          return (
            <div
              key={half[0].date}
              className="review-half"
              style={{ "--weeks": width, "--offset": first, "--columns": columns } as React.CSSProperties}
            >
              <div className="review-months" aria-hidden="true">
                {half
                  .filter((day) => utcDate(day.date).getUTCDate() === 1)
                  .map((day) => (
                    <span key={day.date} style={{ left: ((day.column - first) / width) * 100 + "%" }}>
                      {utcDate(day.date).toLocaleDateString("en", { month: "short", timeZone: "UTC" })}
                    </span>
                  ))}
              </div>
              <svg viewBox={`0 0 ${width * 16} 112`} aria-hidden="true">
                {half.map((day) => (
                  <rect
                    key={day.date}
                    x={(day.column - first) * 16}
                    y={day.row * 16}
                    width="14"
                    height="14"
                    rx="2.5"
                    fill={day.future ? "#14111c" : PURPLES[colorLevel(day.actions, peak)]}
                  >
                    <title>
                      {day.date} · {day.future ? "Outside review" : number(day.actions) + " actions"}
                    </title>
                  </rect>
                ))}
              </svg>
            </div>
          );
        })}
      </div>
    </figure>
  );
}

export function ReviewChannels({ channels, channelRanks }: Pick<YearReview, "channels" | "channelRanks">) {
  if (!channels) return <p className="timeline-empty">Channel data is temporarily unavailable.</p>;
  const { count, posts, top, main, unknown, other } = channels;
  if (!posts && !main && !unknown) return <p className="timeline-empty">No original posts recorded in 2026.</p>;
  return (
    <div className="review-channels">
      <div className="review-channel-total">
        <strong className="numeric-value">{number(posts)}</strong>
        <span>
          {posts === 1 ? "original post" : "original posts"} in <NumberText>{number(count)}</NumberText>{" "}
          {count === 1 ? "channel" : "channels"}
        </span>
      </div>
      {top.length ? (
        <div>
          <h3>Original posts by channel</h3>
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
                <NumberText>{number(sent)}</NumberText> sent · <NumberText>{number(received)}</NumberText> received
              </small>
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
