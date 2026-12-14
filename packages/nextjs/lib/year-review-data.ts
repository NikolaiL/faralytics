import "server-only";
import { createHash } from "node:crypto";
import { unstable_cache } from "next/cache";
import { fillDays, summarize, utcDate } from "~~/lib/activity";
import { loadAvatar } from "~~/lib/avatar";
import {
  reviewMonths,
  dailySeries,
  splitClockRows,
  splitResponseRows,
  type ResponseClockRow,
  type ClockRow,
  type SentMetric,
} from "~~/lib/review-charts";
import type { Chapter } from "~~/lib/review-selection";
import { query } from "~~/lib/clickhouse";
import { loadProfiles } from "~~/lib/profile-data";
import { readWordCounts } from "~~/lib/word-cloud-data";
import { farcasterEpoch } from "~~/lib/word-cloud";
import {
  yearReviewStart,
  matchedReviewRatings,
  type YearReview,
  type ReviewUpdate,
  type ReviewResult,
  type GlobalReviewPost,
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
  yearReviewDailyTopPostSql,
  yearReviewGlobalPostsSql,
  yearReviewReceivedSql,
} from "~~/lib/year-review-queries";
import { summarizeChannels, type Channel, type ChannelPosts } from "~~/lib/year-review-channels";
import { channelDirectory } from "~~/lib/year-review-directory";
import { reportServerError } from "~~/utils/reportServerError";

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

// Cache successful parent rows independently of the directory and rankings.
// Throw on failed reads so a transient error cannot replace good cache data.
const channelParents = unstable_cache(
  async (fid: string, end: string) => {
    const params = { fid, ...paramsFor(end) };
    try {
      return await query<ChannelPosts>(yearReviewChannelsSql, params, { timeoutMs: 5000 });
    } catch {
      // Retry once, after the other concurrent review queries have had time to finish.
      return query<ChannelPosts>(yearReviewChannelsSql, params, { timeoutMs: 7500 });
    }
  },
  ["year-review-channel-parents-v2"],
  { revalidate: 900 },
);

export async function readChannelsWithRanks(fid: string, end: string) {
  const parents = await channelParents(fid, end);
  const directory = parents.some((row) => row.parent_url) ? await channelDirectory() : new Map<string, Channel>();
  const channels = summarizeChannels(parents, directory);
  if (!channels.top.length) return { channels };
  const urls = [...directory].filter(([, c]) => channels.top.some((row) => row.id === c.id)).map(([url]) => url);
  const rows = await optionalRows(readChannelRanks(fid, end, urls), "channel-ranks");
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

const readReviewCore = unstable_cache(
  async (fid: string, end: string) => {
    const params = { fid, start: yearReviewStart, end };
    const [rows, [profile], [status]] = await Promise.all([
      query<ClockRow>(yearReviewOutgoingSql, params),
      loadProfiles([fid], 10000).catch(() => [{ fid, username: null, display_name: null }]),
      query<{ coverage: string }>(
        "SELECT coverage FROM farcaster.dataset_status LIMIT 1",
        {},
        { timeoutMs: 4000 },
      ).catch(() => []),
    ]);
    const { days: sent, hours, weekdays } = splitClockRows(rows);
    const count = (field: SentMetric) => sent.reduce((sum, row) => sum + Number(row[field]), 0);
    const days = sent.map(({ day, actions }) => ({ day, actions: Number(actions) }));
    const { activeDays, longestStreak } = summarize(fillDays(days, yearReviewStart, end, end));
    return {
      profile,
      end,
      days,
      months: reviewMonths(sent, end),
      hours,
      weekdays,
      dailyByType: dailySeries(sent),
      activity: {
        casts: count("casts"),
        replies: count("replies"),
        recasts: count("recasts"),
        likes: count("likes"),
        activeDays,
        longestStreak,
      },
      coverage: status?.coverage ?? "Older pruned or deleted actions may be unavailable.",
    };
  },
  ["year-review-core-v7"],
  { revalidate: 900 },
);

const readResponses = unstable_cache(
  async (fid: string, end: string) =>
    splitResponseRows(await query<ResponseClockRow>(yearReviewReceivedSql, { fid, ...paramsFor(end) }), end),
  ["year-review-responses-v1"],
  { revalidate: 900 },
);
const readConnections = unstable_cache(
  async (fid: string, end: string) => {
    const follows = await loadFollows({ fid, ...paramsFor(end) });
    const incoming = follows.find(({ direction }) => direction === "in");
    const outgoing = follows.find(({ direction }) => direction === "out");
    return {
      follows: {
        followed: Number(outgoing?.follows ?? 0),
        unfollowed: Number(outgoing?.unfollows ?? 0),
        followedYou: Number(incoming?.follows ?? 0),
        unfollowedYou: Number(incoming?.unfollows ?? 0),
      },
    };
  },
  ["year-review-connections-v1"],
  { revalidate: 900 },
);

async function readReviewCounts(fid: string, end: string) {
  const [responses, connections] = await Promise.all([readResponses(fid, end), readConnections(fid, end)]);
  return { ...responses, ...connections };
}
const readReviewWords = unstable_cache(
  async (fid: string, end: string) => {
    const startSecond = utcDate(yearReviewStart).getTime() / 1000 - farcasterEpoch;
    const lastSecond = utcDate(end).getTime() / 1000 - farcasterEpoch + 86399;
    const [words] = await readWordCounts(fid, startSecond, [lastSecond]);
    return { words: words.words };
  },
  ["year-review-words-v1"],
  { revalidate: 900 },
);
const readReviewMutual = unstable_cache(
  async (fid: string, end: string) => {
    const peers = await query<Mutual>(yearReviewMutualSql, { fid, ...paramsFor(end) }, { timeoutMs: 30000 });
    const peerProfiles = await loadProfiles(
      peers.map(({ fid }) => fid),
      6000,
    ).catch(() => []);
    const profilesByFid = new Map(peerProfiles.map((item) => [item.fid, item]));
    return {
      mutual: peers.map((peer) => ({
        profile: profilesByFid.get(peer.fid) ?? { fid: peer.fid, username: null, display_name: null },
        sent: Number(peer.sent),
        received: Number(peer.received),
        mutual: Number(peer.mutual),
      })),
    };
  },
  ["year-review-mutual-v1"],
  { revalidate: 900 },
);

async function readReviewExtras(fid: string, end: string) {
  const [words, people] = await Promise.all([readReviewWords(fid, end), readReviewMutual(fid, end)]);
  return { ...words, ...people };
}
type PostScore = { cast_hash: string; interactions: number };
const readTopPost = unstable_cache(
  async (fid: string, end: string): Promise<YearReview["topPost"]> => {
    const params = { fid, ...paramsFor(end) };
    // Only use a complete snapshot covering this exact UTC cutoff.
    const snapshot =
      process.env.CAST_ENGAGEMENT_DAILY === "1"
        ? await optionalRows(query<PostScore>(yearReviewDailyTopPostSql, params, { timeoutMs: 2500 }), "daily-posts")
        : [];
    const [top] = snapshot.length
      ? snapshot
      : await query<PostScore>(yearReviewTopPostSql, params, { timeoutMs: 35000 });
    if (!top || !/^[0-9a-f]{40}$/i.test(top.cast_hash)) return null;
    const [cast] = await query<{ text: string; timestamp: number }>(
      yearReviewPostSql,
      { fid, hash: top.cast_hash },
      { timeoutMs: 4000 },
    ).catch(() => []);
    const hash = "0x" + top.cast_hash;
    return {
      hash,
      url: `https://farcaster.xyz/~/conversations/${hash}`,
      text: cast?.text.trim() ?? "",
      postedAt: cast ? new Date((Number(cast.timestamp) + farcasterEpoch) * 1000).toISOString() : null,
      interactions: Number(top.interactions),
    };
  },
  ["year-review-net-post-v3"],
  { revalidate: 3600 },
);

export async function readYearReview(
  fid: string,
  end: string,
  progress?: (update: ReviewUpdate) => void,
): Promise<YearReview> {
  const core = readReviewCore(fid, end);
  const ranks = Promise.all([
    optionalRows(readYearReviewRatings(fid, end), "ratings"),
    optionalRows(readFollowRanks(fid, end), "follow-ranks"),
    optionalRows(readCalendar(end), "calendar-ranks"),
  ]);
  const initial = core.then(({ dailyByType, hours, weekdays, ...data }) => {
    // The UI never presents these fields until the corresponding part has arrived.
    const overview: YearReview = {
      ...data,
      channels: null,
      topPost: null,
      words: [],
      mutual: [],
      received: { replies: 0, likes: 0, recasts: 0, people: 0 },
      follows: { followed: 0, unfollowed: 0, followedYou: 0, unfollowedYou: 0 },
    };
    // Keep calendar filters out of the immutable NFT metadata and static exports.
    progress?.({ part: "overview", data: { ...overview, dailyByType, hours, weekdays } });
    return overview;
  });
  const counts = Promise.all([initial, readReviewCounts(fid, end)]).then(([overview, { responseClock, ...data }]) => {
    progress?.({ part: "counts", data: { ...data, responseClock } });
    return { ...overview, ...data };
  });
  const extras = Promise.all([initial, readReviewExtras(fid, end)]).then(([, data]) => {
    progress?.({ part: "extras", data });
    return data;
  });
  const rated = Promise.all([counts, ranks]).then(([data, [ranked, follows, calendar]]) => {
    const population = calendar.reduce((sum, row) => sum + row.accounts, 0);
    const mentionsReceived = Number(ranked.find((row) => Number(row.metric) === 9)?.score ?? 0);
    const ratings = matchedReviewRatings({ ...data, mentionsReceived }, [...ranked, ...follows], population);
    const active = frequencyRating(data.activity.activeDays, calendar, population);
    if (active) ratings["Active days"] = active;
    progress?.({ part: "ratings", data: { ratings, mentionsReceived } });
    return { ratings, mentionsReceived, population };
  });
  // Only the complete recap may degrade gracefully. Direct chapter requests
  // must fail visibly rather than generate artwork with an empty chart.
  const optionalChannels = readChannelsWithRanks(fid, end).catch((error) => {
    reportServerError(error, "/api/year-in-review/channels");
    return { channels: null };
  });
  const channels = Promise.all([initial, optionalChannels]).then(([, result]) => {
    progress?.({ part: "channels", data: result });
    return result;
  });
  const responders = Promise.all([rated, counts, optionalRows(readPeople(end), "people-ranks")]).then(
    ([{ population, ratings }, data, people]) => {
      const rank = frequencyRating(data.received.people, people, population);
      const updated = rank ? { ...ratings, "Distinct people": rank } : ratings;
      progress?.({ part: "responders", data: { ratings: updated } });
      return updated;
    },
  );
  const post = counts.then(async (data) => {
    const topPost = data.activity.casts && data.received.people ? await readTopPost(fid, end) : null;
    progress?.({ part: "post", data: { topPost } });
    return topPost;
  });
  const [data, { mentionsReceived }, channelData, ratings, topPost, extraData] = await Promise.all([
    counts,
    rated,
    channels,
    responders,
    post,
    extras,
  ]);
  return { ...data, ...extraData, ...channelData, ratings, mentionsReceived, topPost };
}

// The global list is independent of the visitor and never falls back to scanning all messages.
export const readGlobalReviewPosts = unstable_cache(
  async (end: string): Promise<GlobalReviewPost[]> => {
    const rows = await query<{
      author: string;
      cast_hash: string;
      like_count: number;
      recast_count: number;
      reply_count: number;
      score: number;
    }>(yearReviewGlobalPostsSql, paramsFor(end), { timeoutMs: 15000 });
    if (!rows.length) return [];
    const profiles = await loadProfiles(
      rows.map((r) => r.author),
      5000,
    );
    const byFid = new Map(profiles.map((p) => [p.fid, p]));
    const posts = await Promise.all(
      rows.map(async (row) => {
        const [cast] = await query<{ text: string; timestamp: number }>(
          yearReviewPostSql,
          { fid: row.author, hash: row.cast_hash },
          { timeoutMs: 4000 },
        );
        const profile = byFid.get(row.author);
        if (!cast || !profile) return null;
        const hash = "0x" + row.cast_hash;
        return {
          profile,
          hash,
          url: `https://farcaster.xyz/~/conversations/${hash}`,
          text: cast.text.trim(),
          postedAt: new Date((Number(cast.timestamp) + farcasterEpoch) * 1000).toISOString(),
          interactions: Number(row.score),
          likes: Number(row.like_count),
          recasts: Number(row.recast_count),
          replies: Number(row.reply_count),
        };
      }),
    );
    return posts.filter((post) => post !== null);
  },
  ["year-review-global-posts-v1"],
  { revalidate: 900 },
);

// Export only the series needed by this chapter. Full recap metadata stays unchanged.
export async function readReviewChapter(fid: string, end: string, chapter: Chapter) {
  const loaders = {
    responses: readResponses,
    connections: readConnections,
    words: readReviewWords,
    people: readReviewMutual,
    channels: readChannelsWithRanks,
  };
  const rankLoader =
    chapter === "connections"
      ? readFollowRanks
      : chapter === "outgoing" || chapter === "responses"
        ? readYearReviewRatings
        : null;
  const [core, details, ranks, calendar] = await Promise.all([
    readReviewCore(fid, end),
    chapter === "activity" || chapter === "outgoing" ? null : loaders[chapter](fid, end),
    rankLoader ? optionalRows(rankLoader(fid, end), "ratings") : [],
    rankLoader ? optionalRows(readCalendar(end), "calendar-ranks") : [],
  ]);
  const data: ReviewResult = {
    profile: core.profile,
    end,
    activity: core.activity,
    coverage: core.coverage,
    days: chapter === "activity" ? core.days : [],
    channels: null,
    topPost: null,
    mutual: [],
    words: [],
    received: { likes: 0, replies: 0, recasts: 0, people: 0 },
    follows: { followed: 0, unfollowed: 0, followedYou: 0, unfollowedYou: 0 },
    ...(chapter === "outgoing" ? { months: core.months, hours: core.hours, weekdays: core.weekdays } : {}),
    ...(chapter === "activity" ? { dailyByType: core.dailyByType } : {}),
    ...details,
  };
  if (ranks.length)
    data.ratings = matchedReviewRatings(
      data,
      ranks,
      calendar.reduce((n, r) => n + r.accounts, 0),
    );
  return data;
}
