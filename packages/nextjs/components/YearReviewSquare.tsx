import type { ReactNode } from "react";
import { OgLogo } from "~~/components/OgLogo";
import { YearReviewFireworks } from "~~/components/YearReviewFireworks";
import { colorLevel, fillDays, grid, PURPLES, utcDate } from "~~/lib/activity";
import { ogChartLayout } from "~~/lib/og-layout";
import { cloudCanvasWordLimit, cloudHeight } from "~~/lib/word-cloud-layout";
import { renderWordCloud } from "~~/lib/word-cloud-artwork";
import { loadYearReviewAvatars } from "~~/lib/year-review-data";
import {
  activeDayPercent,
  reviewRankLabel,
  formatYearReviewPostTime,
  yearReviewVisualSeed,
  type YearReview,
} from "~~/lib/year-review";

const colors = { accent: "#d6ff3f", purple: "#b596f2", text: "#f4effa", muted: "#b6a7c7" };
const number = (value: number) => value.toLocaleString("en-US");

export function Portrait({ image, size, name }: { image?: string | null; size: number; name: string }) {
  const style = { width: size, height: size, borderRadius: "50%", border: "2px solid #b596f2" };
  return image ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={image} width={size} height={size} alt="" style={style} />
  ) : (
    <div
      style={{
        ...style,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "#38244e",
        fontSize: size * 0.32,
      }}
    >
      {name.slice(0, 2).toUpperCase()}
    </div>
  );
}

function Panel({
  title,
  children,
  seed,
  variant,
}: {
  title: string;
  children: ReactNode;
  seed: number;
  variant: number;
}) {
  return (
    <div
      style={{
        display: "flex",
        position: "relative",
        flexDirection: "column",
        overflow: "hidden",
        width: 549,
        height: "100%",
        padding: "18px 22px",
        border: "1px solid #503c64",
        borderRadius: 20,
        backgroundImage: "linear-gradient(135deg,#251932,#15101e)",
      }}
    >
      <div
        style={{
          display: "flex",
          position: "absolute",
          top: -50 + (seed % 35),
          right: -55 + (seed % 70),
          opacity: 0.19,
        }}
      >
        <YearReviewFireworks seed={seed} variant={variant} width={310} height={200} />
      </div>
      <div style={{ color: colors.purple, fontSize: 21, fontWeight: 700, marginBottom: 10 }}>{title}</div>
      {children}
    </div>
  );
}

function Metrics({ entries, ratings }: { entries: [string, number][]; ratings?: YearReview["ratings"] }) {
  return (
    <div style={{ display: "flex", flexWrap: "wrap", flex: 1, rowGap: 8 }}>
      {entries.map(([label, value]) => (
        <div
          key={label}
          style={{ display: "flex", flexDirection: "column", justifyContent: "center", width: "50%", paddingRight: 10 }}
        >
          <div style={{ fontSize: 15, color: colors.muted }}>{label}</div>
          <div style={{ display: "flex", alignItems: "center", gap: 9, marginTop: 3 }}>
            <span
              style={{
                fontWeight: 900,
                fontSize: Math.min(32, Math.floor((ratings?.[label] ? 159 : 300) / number(value).length)),
                letterSpacing: -1,
              }}
            >
              {number(value)}
            </span>
            {ratings?.[label] && (
              <span
                style={{
                  display: "flex",
                  flexDirection: "column",
                  fontWeight: 700,
                  fontSize: 13,
                  color: colors.accent,
                }}
              >
                {reviewRankLabel(ratings[label])
                  .split(" · ")
                  .map((part) => (
                    <span key={part}>{part}</span>
                  ))}
              </span>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

export async function prepareYearReviewSquare(data: YearReview) {
  const [avatars, cloud] = await Promise.all([
    loadYearReviewAvatars(data),
    data.words.length ? renderWordCloud(data.words.slice(0, cloudCanvasWordLimit), cloudHeight) : null,
  ]);
  const seed = yearReviewVisualSeed(data);
  const renderedAt = new Date().toISOString().slice(0, 19).replace("T", " · ");
  const label = data.profile.username ? `@${data.profile.username}` : `FID ${data.profile.fid}`;
  const { cells, columns } = grid(fillDays(data.days, "2026-01-01", "2026-12-31", data.end));
  const chart = ogChartLayout(columns);
  const peak = Math.max(1, ...cells.map(({ actions }) => actions));
  const post = data.topPost;
  return (
    <div
      style={{
        display: "flex",
        position: "relative",
        flexDirection: "column",
        width: 1200,
        height: 1200,
        padding: "34px 44px",
        color: colors.text,
        fontFamily: "FaralyticsSans",
        backgroundImage: `radial-gradient(ellipse at ${28 + (seed % 45)}% 4%,#3b2356,transparent 55%),linear-gradient(145deg,#171020,#0d0b12 70%)`,
      }}
    >
      <div style={{ display: "flex", position: "absolute", top: 42, right: 140, opacity: 0.3 }}>
        <YearReviewFireworks seed={seed} width={500} height={324} />
      </div>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", height: 64 }}>
        <OgLogo />
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          <span
            style={{ fontSize: Math.min(33, Math.floor(640 / label.length)), fontWeight: 700, color: colors.purple }}
          >
            {label}
          </span>
          <Portrait image={avatars[0]} size={60} name={label.replace("@", "")} />
        </div>
      </div>
      <div
        style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 12, height: 90 }}
      >
        <div style={{ display: "flex", alignItems: "baseline", gap: 20 }}>
          <span style={{ color: colors.accent, fontSize: 88, fontWeight: 900, letterSpacing: -5, lineHeight: 1 }}>
            2026
          </span>
          <span style={{ fontSize: 48, fontWeight: 700, letterSpacing: -2 }}>in review</span>
        </div>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 5 }}>
          <span style={{ color: colors.purple, fontSize: 13, letterSpacing: 2 }}>THE NEW YEAR EDITION</span>
          <span style={{ fontSize: 22, fontWeight: 700 }}>Active days · {activeDayPercent(data)}</span>
          {data.ratings?.["Active days"] && (
            <span style={{ fontWeight: 700, fontSize: 15, color: colors.accent }}>
              {reviewRankLabel(data.ratings["Active days"])}
            </span>
          )}
        </div>
      </div>
      <div
        style={{
          display: "flex",
          position: "relative",
          alignSelf: "center",
          flexShrink: 0,
          width: chart.width,
          height: chart.height + 24,
          marginTop: 8,
        }}
      >
        {cells
          .filter(({ date }) => utcDate(date).getUTCDate() === 1)
          .map((day) => (
            <div
              key={day.date}
              style={{
                display: "flex",
                position: "absolute",
                left: day.column * chart.step,
                top: 0,
                color: colors.muted,
                fontSize: 12,
              }}
            >
              {utcDate(day.date).toLocaleDateString("en", { month: "short", timeZone: "UTC" })}
            </div>
          ))}
        <svg
          width={chart.width}
          height={chart.height}
          viewBox={`0 0 ${chart.width} ${chart.height}`}
          style={{ position: "absolute", top: 24, left: 0 }}
        >
          {cells.map((day) => (
            <rect
              key={day.date}
              x={day.column * chart.step}
              y={day.row * chart.step}
              width={chart.cellSize}
              height={chart.cellSize}
              rx="3"
              fill={day.future ? "#14111c" : PURPLES[colorLevel(day.actions, peak)]}
            />
          ))}
        </svg>
      </div>
      <div style={{ display: "flex", gap: 14, height: 200, marginTop: 14 }}>
        <Panel title="What you did" seed={seed} variant={1}>
          <Metrics
            ratings={data.ratings}
            entries={[
              ["Original casts", data.activity.casts],
              ["Replies sent", data.activity.replies],
              ["Recasts sent", data.activity.recasts],
              ["Likes sent", data.activity.likes],
            ]}
          />
        </Panel>
        <Panel title="How people responded" seed={seed} variant={2}>
          <Metrics
            ratings={data.ratings}
            entries={[
              ["Replies received", data.received.replies],
              ["Recasts received", data.received.recasts],
              ["Likes received", data.received.likes],
              ["Distinct people", data.received.people],
            ]}
          />
        </Panel>
      </div>
      <div style={{ display: "flex", gap: 14, height: 246, marginTop: 14 }}>
        <Panel title="How you’ve connected" seed={seed} variant={3}>
          <Metrics
            ratings={data.ratings}
            entries={[
              ["People you followed", data.follows.followed],
              ["People you unfollowed", data.follows.unfollowed],
              ["People who followed you", data.follows.followedYou],
              ["People who unfollowed you", data.follows.unfollowedYou],
            ]}
          />
          {data.channels && data.channels.count > 0 && (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 10,
                borderTop: "1px solid #513869",
                paddingTop: 10,
                marginTop: 6,
                fontSize: 16,
              }}
            >
              <span style={{ fontWeight: 700, color: colors.accent }}>
                {number(data.channels.posts)} {data.channels.posts === 1 ? "post" : "posts"}
              </span>
              <span>
                in {number(data.channels.count)} {data.channels.count === 1 ? "channel" : "channels"}
              </span>
              <span
                style={{
                  marginLeft: "auto",
                  maxWidth: 210,
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  color: colors.purple,
                }}
              >
                {data.channelRanks?.[data.channels.top[0].id]
                  ? "#" + number(data.channelRanks[data.channels.top[0].id]) + " in "
                  : "Top · "}
                /{data.channels.top[0].id}
              </span>
            </div>
          )}
        </Panel>
        <Panel title="Your words" seed={seed} variant={4}>
          {cloud ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={`data:image/png;base64,${cloud.toString("base64")}`}
              width={440}
              height={195}
              alt=""
              style={{ alignSelf: "center" }}
            />
          ) : (
            <div style={{ color: colors.muted, fontSize: 20 }}>No matching words captured</div>
          )}
        </Panel>
      </div>
      {post && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 20,
            padding: "14px 20px",
            height: 110,
            marginTop: 14,
            border: "1px solid #715095",
            borderRadius: 18,
            background: "#25182f",
          }}
        >
          <div style={{ display: "flex", flexDirection: "column", flex: 1, gap: 7 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
              <span style={{ color: colors.accent, fontSize: 16, fontWeight: 700 }}>Most engaged post</span>
              {post.postedAt && (
                <span style={{ color: colors.muted, fontSize: 12 }}>{formatYearReviewPostTime(post.postedAt)}</span>
              )}
            </div>
            <span style={{ fontSize: 18, lineHeight: 1.3, lineClamp: 2 }}>
              {post.text
                .replace(/https?:\/\/\S+/g, "")
                .replace(/\s+/g, " ")
                .trim() || "View the original post on Farcaster"}
            </span>
          </div>
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              width: 150,
              borderLeft: "1px solid #604270",
            }}
          >
            <span
              style={{
                color: colors.accent,
                fontSize: Math.min(44, Math.floor(185 / number(post.interactions).length)),
                fontWeight: 900,
              }}
            >
              {number(post.interactions)}
            </span>
            <span style={{ color: colors.muted, fontSize: 13 }}>interactions</span>
          </div>
        </div>
      )}
      <div style={{ display: "flex", flexDirection: "column", marginTop: 16 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
          <span style={{ color: colors.purple, fontSize: 22, fontWeight: 700 }}>The Magnificent Seven</span>
          <span style={{ color: colors.muted, fontSize: 13 }}>People you interacted most with</span>
        </div>
        <div style={{ display: "flex", gap: 7 }}>
          {data.mutual.map(({ profile, mutual }, index) => {
            const name = profile.username ? `@${profile.username}` : `FID ${profile.fid}`;
            return (
              <div
                key={profile.fid}
                style={{
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 6,
                  width: 153,
                  height: 104,
                  borderRadius: 15,
                  background: index ? "#1b1424" : "#2b1c3e",
                }}
              >
                <Portrait image={avatars[index + 1]} size={44} name={name.replace("@", "")} />
                <span
                  style={{
                    fontSize: 14,
                    fontWeight: 700,
                    maxWidth: 138,
                    whiteSpace: "nowrap",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                  }}
                >
                  {name}
                </span>
                <span
                  style={{
                    color: colors.accent,
                    fontSize: Math.min(20, Math.floor(180 / number(mutual).length)),
                    fontWeight: 900,
                  }}
                >
                  {number(mutual)}
                </span>
              </div>
            );
          })}
          {!data.mutual.length && (
            <span style={{ color: colors.muted, fontSize: 18 }}>No mutual interactions captured</span>
          )}
        </div>
      </div>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          marginTop: "auto",
          paddingTop: 12,
          fontSize: 12,
          color: colors.muted,
        }}
      >
        <span>{`Rendered ${renderedAt} UTC`}</span>
        <span>created with viniapp</span>
      </div>
    </div>
  );
}
