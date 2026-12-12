import { OgLogo } from "~~/components/OgLogo";
import { YearReviewFireworks } from "~~/components/YearReviewFireworks";
import { Portrait } from "~~/components/YearReviewSquare";
import { renderWordCloud } from "~~/lib/word-cloud-artwork";
import { cloudCanvasWordLimit, cloudHeight, cloudWidth } from "~~/lib/word-cloud-layout";
import { loadYearReviewAvatars } from "~~/lib/year-review-data";
import {
  formatYearReviewPostTime,
  reviewRankLabel,
  yearReviewMutualTitle,
  yearReviewYear,
  yearReviewVisualSeed,
  type YearReview,
} from "~~/lib/year-review";

const accent = "#d6ff3f",
  lilac = "#cfb4ff",
  muted = "#c0aed7";
const number = (value: number) => value.toLocaleString("en-US");

export function GenericYearReviewOg({ height }: { height: 600 | 800 }) {
  const compact = height === 600;
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        width: 1200,
        height,
        padding: compact ? "44px 64px" : "64px",
        backgroundImage:
          "radial-gradient(ellipse at 78% 40%,#522d85,transparent 59%),linear-gradient(130deg,#241632,#0d0b12 75%)",
        fontFamily: "FaralyticsSans",
        color: "#f5f0fc",
      }}
    >
      <div style={{ display: "flex", position: "absolute", right: -48, top: (height - 478) / 2 }}>
        <YearReviewFireworks width={740} height={478} />
      </div>
      <OgLogo />
      <div style={{ display: "flex", flexDirection: "column", fontWeight: 900, lineHeight: 1 }}>
        <div style={{ display: "flex", color: accent, fontSize: compact ? 174 : 196, letterSpacing: -8 }}>
          {yearReviewYear}
        </div>
        <div style={{ display: "flex", fontSize: compact ? 96 : 108, letterSpacing: -4 }}>in review</div>
      </div>
      <div style={{ display: "flex", color: lilac, fontWeight: 700, fontSize: 36 }}>See your year on Farcaster</div>
    </div>
  );
}

export async function prepareYearReviewOg(data: YearReview, height: 600 | 800 = 800) {
  const [avatars, cloud] = await Promise.all([
    loadYearReviewAvatars(data),
    data.words.length ? renderWordCloud(data.words.slice(0, cloudCanvasWordLimit), cloudHeight) : null,
  ]);
  return <YearReviewOg data={data} avatars={avatars} cloud={cloud} height={height} />;
}

function YearReviewOg({
  data,
  avatars,
  cloud,
  height,
}: {
  data: YearReview;
  avatars: (string | null)[];
  cloud: Buffer | null;
  height: 600 | 800;
}) {
  const compact = height === 600;
  const seed = yearReviewVisualSeed(data);
  const post = compact ? null : data.topPost;
  const label = data.profile.username ? `@${data.profile.username}` : `FID ${data.profile.fid}`;
  const renderedAt = new Date().toISOString().slice(0, 19).replace("T", " · ");
  const stats = [
    [data.activity.casts, "Original casts"],
    [data.activity.replies, "Replies sent"],
    [data.received.likes, "Likes received"],
  ] as const;
  const ranked = stats.some(([, title]) => data.ratings?.[title]);
  const panelHeight = compact ? 208 : 248;
  const cloudSize = Math.round(((panelHeight - 10) * cloudWidth) / cloudHeight);
  const size = compact ? 70 : 88;
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        width: 1200,
        height,
        position: "relative",
        padding: compact ? "24px 44px" : "32px 44px",
        backgroundImage: `radial-gradient(ellipse at ${55 + (seed % 35)}% 16%,#563189,transparent 58%),linear-gradient(130deg,#241632,#0d0b12 75%)`,
        fontFamily: "FaralyticsSans",
        color: "#f5f0fc",
      }}
    >
      <div style={{ display: "flex", position: "absolute", top: compact ? -54 : -34, right: -28, opacity: 0.65 }}>
        <YearReviewFireworks seed={seed} variant={4} width={560} height={360} />
      </div>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <OgLogo />
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          <span
            style={{
              fontSize: compact ? 34 : 40,
              fontWeight: 700,
              maxWidth: 730,
              overflow: "hidden",
              whiteSpace: "nowrap",
              textOverflow: "ellipsis",
            }}
          >
            {label}
          </span>
          <Portrait image={avatars[0]} name={data.profile.username || "FC"} size={compact ? 60 : 72} />
        </div>
      </div>
      <div
        style={{
          display: "flex",
          alignItems: "baseline",
          gap: 22,
          height: compact ? 112 : 138,
          marginTop: compact ? -12 : -14,
          fontWeight: 900,
          letterSpacing: -5,
          lineHeight: 1,
        }}
      >
        <span style={{ fontSize: compact ? 106 : 130, color: accent }}>{yearReviewYear}</span>
        <span style={{ fontSize: compact ? 78 : 96 }}>in review</span>
      </div>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          height: compact ? 150 : 176,
          borderRadius: 26,
          backgroundImage: "linear-gradient(105deg,#573488,#362052 80%)",
          border: "1px solid #775796",
        }}
      >
        {stats.map(([value, title], i) => (
          <div
            key={title}
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              width: 370,
              gap: 5,
              borderLeft: i ? "1px solid #8b68b2" : "none",
            }}
          >
            <span
              style={{
                fontSize: Math.min(compact ? 61 : 75, Math.floor(464 / number(value).length)),
                fontWeight: 900,
                color: i === 0 ? accent : "#faf5ff",
                lineHeight: 1.05,
                letterSpacing: -2,
              }}
            >
              {number(value)}
            </span>
            <span style={{ fontWeight: 700, fontSize: compact ? 26 : 30, color: "#e7dafc" }}>{title}</span>
            {ranked && (
              <span style={{ fontWeight: 700, color: accent, fontSize: compact ? 21 : 24, height: compact ? 26 : 29 }}>
                {data.ratings?.[title] ? reviewRankLabel(data.ratings[title]) : ""}
              </span>
            )}
          </div>
        ))}
      </div>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-around",
          height: panelHeight,
          marginTop: "auto",
        }}
      >
        {cloud && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            alt=""
            width={cloudSize}
            height={panelHeight - 10}
            src={`data:image/png;base64,${cloud.toString("base64")}`}
          />
        )}
        {data.mutual.length > 0 && (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: compact ? 14 : 18 }}>
            <span style={{ fontSize: compact ? 34 : 38, letterSpacing: -1, fontWeight: 700, color: lilac }}>
              {yearReviewMutualTitle}
            </span>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "center" }}>
              {data.mutual.map(({ profile }, i) => (
                <div key={profile.fid} style={{ display: "flex", marginLeft: i ? -14 : 0 }}>
                  <Portrait image={avatars[i + 1]} size={size} name={profile.username || "FC"} />
                </div>
              ))}
            </div>
            <span style={{ fontSize: compact ? 23 : 24, color: muted }}>People you interacted most with</span>
          </div>
        )}
        {!cloud && !data.mutual.length && (
          <div style={{ display: "flex", color: lilac, fontSize: 36, fontWeight: 700 }}>Your year on Farcaster</div>
        )}
      </div>
      {post && (
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            borderTop: "1px solid #624780",
            paddingTop: 14,
            marginTop: "auto",
            gap: 6,
          }}
        >
          <div style={{ display: "flex", gap: 16, alignItems: "center", fontSize: 20, color: muted }}>
            <span style={{ color: accent, fontWeight: 700, fontSize: 24 }}>Most engaged post</span>
            {post.postedAt && <span>{formatYearReviewPostTime(post.postedAt)}</span>}
            <span style={{ marginLeft: "auto", fontWeight: 700, color: lilac }}>
              {number(post.interactions)} interactions
            </span>
          </div>
          <div
            style={{
              display: "block",
              lineClamp: 1,
              fontSize: 25,
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
            }}
          >
            {post.text
              .replace(/https?:\/\/\S+/gi, "")
              .replace(/\s+/g, " ")
              .trim() || "View the original cast on Farcaster"}
          </div>
        </div>
      )}
      <div style={{ display: "flex", justifyContent: "space-between", marginTop: "auto", fontSize: 15, color: muted }}>
        <span>{`Rendered ${renderedAt} UTC`}</span>
        <span>created with viniapp</span>
      </div>
    </div>
  );
}
