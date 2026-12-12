import "server-only";
import { createHash } from "node:crypto";
import { unstable_cache } from "next/cache";
import { fillDays, summarize, utcDate } from "~~/lib/activity";
import { loadAvatar } from "~~/lib/avatar";
import { query } from "~~/lib/clickhouse";
import { loadProfiles } from "~~/lib/profile-data";
import { readWordCounts } from "~~/lib/word-cloud-data";
import { farcasterEpoch } from "~~/lib/word-cloud";
import {
  yearReviewStart,
  matchedReviewRatings,
  type YearReview,
  frequencyRating,
  type ReviewFrequency,
  type ReviewRankRow,
} from "~~/lib/year-review";
import {
  yearReviewChannelsSql,
  yearReviewFollowsSql,
  yearReviewMutualSql,
  yearReviewOutgoingSql,
  yearReviewPostSql,
  yearReviewRatingsSql,
  yearReviewFollowRanksSql,
  yearReviewPeopleRanksSql,
  yearReviewCalendarRanksSql,
  yearReviewChannelRanksSql,
  yearReviewTopPostSql,
  yearReviewReceivedSql,
} from "~~/lib/year-review-queries";
import { summarizeChannels, type ChannelPosts } from "~~/lib/year-review-channels";
import { channelDirectory } from "~~/lib/year-review-directory";
import { reportServerError } from "~~/utils/reportServerError";

async function readChannels(params: Record<string, string>) {
  try {
    const rows = await query<ChannelPosts>(yearReviewChannelsSql, params, { timeoutMs: 5000 });
    return summarizeChannels(rows, rows.some((row) => row.parent_url) ? await channelDirectory() : new Map());
  } catch (error) {
    reportServerError(error, "/api/year-in-review/channels");
    return null;
  }
}

type Counts = { casts: number; replies: number; recasts: number; likes: number };
type Received = YearReview["received"];
type Mutual = { fid: string; sent: number; received: number; mutual: number };

const paramsFor = (end: string) => ({ start: yearReviewStart, end });
async function optionalRows<T>(request: Promise<T[]>, source: string) {
  return request.catch((error) => {
    reportServerError(error, "/api/year-in-review/" + source);
    return [];
  });
}

const readYearReviewRatings = unstable_cache(
  (fid: string, end: string) =>
    query<ReviewRankRow>(yearReviewRatingsSql, { fid, ...paramsFor(end) }, { timeoutMs: 10000 }),
  ["year-review-top-casters-v1"],
  { revalidate: 300 },
);

const readFollowRanks = unstable_cache(
  async (fid: string, end: string) => {
    const rows = await query<{ metric_id: number; score: number; rank: number }>(
      yearReviewFollowRanksSql,
      { fid, end },
      { timeoutMs: 10000 },
    );
    return rows.map(({ metric_id, ...row }) => ({ ...row, metric: Number(metric_id) }));
  },
  ["year-review-follow-ranks-v1"],
  { revalidate: 300 },
);

const readCalendar = unstable_cache(
  async (end: string) =>
    (
      await query<{ days_active: number; accounts: number }>(yearReviewCalendarRanksSql, paramsFor(end), {
        timeoutMs: 15000,
      })
    ).map((row) => ({ score: Number(row.days_active), accounts: Number(row.accounts) })),
  ["year-review-active-cohort-v1"],
  { revalidate: 3600 },
);
const readPeople = unstable_cache(
  (end: string) => query<ReviewFrequency>(yearReviewPeopleRanksSql, paramsFor(end), { timeoutMs: 18000 }),
  ["year-review-response-frequency-v1"],
  { revalidate: 3600 },
);

const readChannelRanks = unstable_cache(
  async (fid: string, end: string, urls: string[]) =>
    query<{ channel: number; score: number; rank: number }>(
      yearReviewChannelRanksSql,
      {
        fid,
        ...paramsFor(end),
        urls:
          "[" +
          urls.map((url) => "'" + createHash("sha256").update(url).digest("hex").toUpperCase() + "'").join(",") +
          "]",
      },
      { timeoutMs: 15000 },
    ),
  ["year-review-channel-ranks-v1"],
  { revalidate: 3600 },
);

async function rankedChannels(params: Record<string, string>) {
  const channels = await readChannels(params);
  if (!channels?.top.length) return { channels };
  const directory = await channelDirectory();
  const urls = [...directory].filter(([, c]) => channels.top.some((row) => row.id === c.id)).map(([url]) => url);
  const rows = await optionalRows(readChannelRanks(params.fid, params.end, urls), "channel-ranks");
  const channelRanks: Record<string, number> = {};
  for (const row of rows) {
    const id = directory.get(urls[Number(row.channel) - 1])?.id;
    if (id && channels.top.some((c) => c.id === id && c.posts === Number(row.score)))
      channelRanks[id] = Number(row.rank);
  }
  return { channels, channelRanks };
}

// Reuse processed thumbnails (including failed relays) across FC, X and NFT renders.
const reviewAvatar = unstable_cache(
  async (url: string) => {
    const bytes = await loadAvatar(url);
    return bytes ? `data:image/png;base64,${bytes.toString("base64")}` : null;
  },
  ["year-review-avatar-v1"],
  { revalidate: 900 },
);

export function loadYearReviewAvatars(data: YearReview) {
  return Promise.all(
    [data.profile, ...data.mutual.map(({ profile }) => profile)].map(({ pfp_url }) =>
      pfp_url ? reviewAvatar(pfp_url) : null,
    ),
  );
}

async function loadFollows(params: Record<string, string>) {
  const [row] = await optionalRows(
    query<YearReview["follows"]>(
      `SELECT followed, unfollowed, followed_you AS followedYou, unfollowed_you AS unfollowedYou
    FROM farcaster.unique_follow_counts_yearly WHERE year = toYear({end:Date}) AND through = {end:Date} AND fid = {fid:UInt64}`,
      params,
      { timeoutMs: 4000 },
    ),
    "follow-counts",
  );
  if (row)
    return [
      { direction: "out", follows: row.followed, unfollows: row.unfollowed },
      { direction: "in", follows: row.followedYou, unfollows: row.unfollowedYou },
    ];
  return query<{ direction: "in" | "out"; follows: number; unfollows: number }>(yearReviewFollowsSql, params);
}

const readReviewTotals = unstable_cache(
  async (fid: string, end: string): Promise<YearReview> => {
    const params = { fid, start: yearReviewStart, end };
    const startSecond = utcDate(yearReviewStart).getTime() / 1000 - farcasterEpoch;
    const lastSecond = utcDate(end).getTime() / 1000 - farcasterEpoch + 86399;
    const [sent, [received], [top], follows, [words], [profile], [status], peers, channels] = await Promise.all([
      query<Counts & { day: string; actions: number }>(yearReviewOutgoingSql, params),
      query<Received>(yearReviewReceivedSql, params),
      query<{ cast_hash: string; interactions: number }>(yearReviewTopPostSql, params, { timeoutMs: 35000 }),
      loadFollows(params),
      readWordCounts(fid, startSecond, [lastSecond]),
      loadProfiles([fid], 10000).catch(() => [{ fid, username: null, display_name: null }]),
      query<{ coverage: string }>(
        "SELECT coverage FROM farcaster.dataset_status LIMIT 1",
        {},
        { timeoutMs: 4000 },
      ).catch(() => []),
      query<Mutual>(yearReviewMutualSql, params, { timeoutMs: 30000 }),
      rankedChannels(params),
    ]);
    const count = (field: keyof Counts) => sent.reduce((sum, row) => sum + Number(row[field]), 0);
    const days = sent.map(({ day, actions }) => ({ day, actions: Number(actions) }));
    const { activeDays, longestStreak } = summarize(fillDays(days, yearReviewStart, end, end));
    const incoming = follows.find(({ direction }) => direction === "in");
    const outgoing = follows.find(({ direction }) => direction === "out");
    const topHash = top && /^[0-9a-f]{40}$/i.test(top.cast_hash) ? top.cast_hash : null;
    const [peerProfiles, [cast]] = await Promise.all([
      loadProfiles(
        peers.map(({ fid }) => fid),
        6000,
      ).catch(() => []),
      topHash
        ? query<{ text: string; timestamp: number }>(
            yearReviewPostSql,
            { fid, hash: topHash },
            { timeoutMs: 4000 },
          ).catch(() => [])
        : [],
    ]);
    const profilesByFid = new Map(peerProfiles.map((item) => [item.fid, item]));
    let topPost: YearReview["topPost"] = null;
    if (top && topHash) {
      const hash = `0x${topHash}`;
      topPost = {
        hash,
        url: `https://farcaster.xyz/~/conversations/${hash}`,
        text: cast?.text.trim() ?? "",
        postedAt: cast ? new Date((Number(cast.timestamp) + farcasterEpoch) * 1000).toISOString() : null,
        interactions: Number(top.interactions),
      };
    }
    return {
      profile,
      end,
      days,
      ...channels,
      activity: {
        casts: count("casts"),
        replies: count("replies"),
        recasts: count("recasts"),
        likes: count("likes"),
        activeDays,
        longestStreak,
      },
      received: {
        replies: Number(received?.replies ?? 0),
        likes: Number(received?.likes ?? 0),
        recasts: Number(received?.recasts ?? 0),
        people: Number(received?.people ?? 0),
      },
      topPost,
      mutual: peers.map((peer) => ({
        profile: profilesByFid.get(peer.fid) ?? { fid: peer.fid, username: null, display_name: null },
        sent: Number(peer.sent),
        received: Number(peer.received),
        mutual: Number(peer.mutual),
      })),
      follows: {
        followed: Number(outgoing?.follows ?? 0),
        unfollowed: Number(outgoing?.unfollows ?? 0),
        followedYou: Number(incoming?.follows ?? 0),
        unfollowedYou: Number(incoming?.unfollows ?? 0),
      },
      words: words.words,
      coverage: status?.coverage ?? "Older pruned or deleted actions may be unavailable.",
    };
  },
  ["year-review-2026-v8"],
  { revalidate: 900 },
);

export async function readYearReview(fid: string, end: string): Promise<YearReview> {
  const [data, ranked, follows, calendar, people] = await Promise.all([
    readReviewTotals(fid, end),
    optionalRows(readYearReviewRatings(fid, end), "ratings"),
    optionalRows(readFollowRanks(fid, end), "follow-ranks"),
    optionalRows(readCalendar(end), "calendar-ranks"),
    optionalRows(readPeople(end), "people-ranks"),
  ]);
  const population = calendar.reduce((sum, row) => sum + row.accounts, 0);
  const mentionsReceived = Number(ranked.find((row) => Number(row.metric) === 9)?.score ?? 0);
  const ratings = matchedReviewRatings({ ...data, mentionsReceived }, [...ranked, ...follows], population);
  const active = frequencyRating(data.activity.activeDays, calendar, population);
  const responders = frequencyRating(data.received.people, people, population);
  if (active) ratings["Active days"] = active;
  if (responders) ratings["Distinct people"] = responders;
  return { ...data, mentionsReceived, ratings };
}
