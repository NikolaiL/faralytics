import "server-only";
import { unstable_cache } from "next/cache";
import { fillDays, summarize, utcDate } from "~~/lib/activity";
import { loadAvatar } from "~~/lib/avatar";
import { query } from "~~/lib/clickhouse";
import { loadProfiles } from "~~/lib/profile-data";
import { readWordCounts } from "~~/lib/word-cloud-data";
import { farcasterEpoch } from "~~/lib/word-cloud";
import { yearReviewStart, matchedReviewRatings, type YearReview, type ReviewRankRow } from "~~/lib/year-review";
import {
  yearReviewChannelsSql,
  yearReviewFollowsSql,
  yearReviewMutualSql,
  yearReviewOutgoingSql,
  yearReviewPostSql,
  yearReviewRatingsSql,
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
type Received = YearReview["received"] & { cast_hash: string; all_casts: number };
type Mutual = { fid: string; sent: number; received: number; mutual: number };

const readYearReviewRatings = unstable_cache(
  (fid: string, end: string) => query<ReviewRankRow>(yearReviewRatingsSql, { fid, end }, { timeoutMs: 4000 }),
  ["year-review-ratings-active-v2"],
  { revalidate: 300 },
);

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

const readReviewTotals = unstable_cache(
  async (fid: string, end: string): Promise<YearReview> => {
    const params = { fid, start: yearReviewStart, end };
    const startSecond = utcDate(yearReviewStart).getTime() / 1000 - farcasterEpoch;
    const lastSecond = utcDate(end).getTime() / 1000 - farcasterEpoch + 86399;
    const [sent, receivedRows, follows, [words], [profile], [status], peers, channels] = await Promise.all([
      query<Counts & { day: string; actions: number }>(yearReviewOutgoingSql, params),
      query<Received>(yearReviewReceivedSql, params, { timeoutMs: 35000 }),
      query<{ direction: "in" | "out"; follows: number; unfollows: number }>(yearReviewFollowsSql, params),
      readWordCounts(fid, startSecond, [lastSecond]),
      loadProfiles([fid], 10000).catch(() => [{ fid, username: null, display_name: null }]),
      query<{ coverage: string }>(
        "SELECT coverage FROM farcaster.dataset_status LIMIT 1",
        {},
        { timeoutMs: 4000 },
      ).catch(() => []),
      query<Mutual>(yearReviewMutualSql, params, { timeoutMs: 30000 }),
      readChannels(params),
    ]);
    const count = (field: keyof Counts) => sent.reduce((sum, row) => sum + Number(row[field]), 0);
    const days = sent.map(({ day, actions }) => ({ day, actions: Number(actions) }));
    const { activeDays, longestStreak } = summarize(fillDays(days, yearReviewStart, end, end));
    const incoming = follows.find(({ direction }) => direction === "in");
    const outgoing = follows.find(({ direction }) => direction === "out");
    const received = receivedRows.find((row) => Number(row.all_casts) === 1);
    const top = receivedRows.find((row) => Number(row.all_casts) === 0);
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
        interactions: Number(top.replies) + Number(top.likes) + Number(top.recasts),
      };
    }
    return {
      profile,
      end,
      days,
      channels,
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
  ["year-review-2026-v7"],
  { revalidate: 900 },
);

export async function readYearReview(fid: string, end: string): Promise<YearReview> {
  const [data, ranked] = await Promise.all([
    readReviewTotals(fid, end),
    readYearReviewRatings(fid, end).catch((error) => {
      reportServerError(error, "/api/year-in-review/ratings");
      return [];
    }),
  ]);
  return { ...data, ratings: matchedReviewRatings(data, ranked) };
}
