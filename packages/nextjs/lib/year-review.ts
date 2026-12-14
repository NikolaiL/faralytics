import type { ClockTotals, dailySeries, splitResponseRows } from "./review-charts.ts";
import { dateKey, InputError, utcDate, type Profile } from "./activity.ts";
import type { summarizeChannels } from "./year-review-channels.ts";
import { formatShareText, shareCredit, type ShareTarget } from "./share-credit.ts";

export const yearReviewYear = "2026";
export const yearReviewStart = `${yearReviewYear}-01-01`;
export const sectionNames = {
  outgoing: "What I did",
  activity: "My activity",
  responses: "How people responded",
  connections: "How I connected",
  channels: "My Channels",
  words: "My words",
  people: "My Magnificent Seven",
} as const;

export function reviewConnectionStats(follows: YearReview["follows"]): [string, number][] {
  return [
    ["People I followed", follows.followed],
    ["People I unfollowed", follows.unfollowed],
    ["People who followed me", follows.followedYou],
    ["People who unfollowed me", follows.unfollowedYou],
  ];
}
export type YearReviewRating = { rank: number; percentile: number; topPercent: number };
export type YearReview = {
  profile: Profile;
  end: string;
  ratings?: Record<string, YearReviewRating>;
  mentionsReceived?: number;
  channelRanks?: Record<string, number>;
  days: { day: string; actions: number }[];
  months?: ClockTotals[];
  channels: ReturnType<typeof summarizeChannels> | null;
  activity: {
    casts: number;
    replies: number;
    recasts: number;
    likes: number;
    activeDays: number;
    longestStreak: number;
  };
  received: { replies: number; recasts: number; likes: number; people: number };
  topPost: { hash: string; url: string; text: string; postedAt: string | null; interactions: number } | null;
  mutual: { profile: Profile; sent: number; received: number; mutual: number }[];
  follows: { followed: number; unfollowed: number; followedYou: number; unfollowedYou: number };
  words: [string, number][];
  coverage: string;
};

export type GlobalReviewPost = NonNullable<YearReview["topPost"]> & {
  profile: Profile;
  likes: number;
  replies: number;
  recasts: number;
};

export type ReviewResult = YearReview & {
  sharePath?: string | null;
  dailyByType?: ReturnType<typeof dailySeries>;
  hours?: ClockTotals[];
  weekdays?: ClockTotals[];
  responseClock?: ReturnType<typeof splitResponseRows>["responseClock"];
};
export type ReviewUpdate =
  | { part: "overview"; data: ReviewResult }
  | { part: "counts"; data: Pick<ReviewResult, "received" | "follows" | "responseClock"> }
  | { part: "ratings" | "responders"; data: Pick<YearReview, "ratings" | "mentionsReceived"> }
  | { part: "extras"; data: Pick<YearReview, "mutual" | "words"> }
  | { part: "channels"; data: Pick<YearReview, "channels" | "channelRanks"> }
  | { part: "post"; data: Pick<YearReview, "topPost"> };

export function yearReviewVisualSeed(data: Pick<YearReview, "profile" | "activity" | "words">) {
  const fingerprint = JSON.stringify([data.profile.fid, data.activity, data.words]);
  let seed = 2166136261;
  for (let index = 0; index < fingerprint.length; index++)
    seed = Math.imul(seed ^ fingerprint.charCodeAt(index), 16777619);
  return seed >>> 0;
}

export function yearReviewEnd(input: unknown, now = new Date()) {
  const yesterday = dateKey(new Date(now.getTime() - 86_400_000));
  const limit = yesterday < `${yearReviewYear}-12-31` ? yesterday : `${yearReviewYear}-12-31`;
  const end = input ?? limit;
  if (
    typeof end !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(end) ||
    !Number.isFinite(utcDate(end).getTime()) ||
    dateKey(utcDate(end)) !== end ||
    end < yearReviewStart ||
    end > limit
  )
    throw new InputError("Choose a completed UTC day in 2026.");
  return end;
}

export function yearReviewPath(user: string, ts?: string, share?: string) {
  if (!user) return "/year-in-review";
  return `/year-in-review?${new URLSearchParams({ user, ...(ts ? { ts } : {}), ...(share ? { share } : {}) })}`;
}

const postTime = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  month: "short",
  day: "numeric",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

export function formatYearReviewPostTime(postedAt: string) {
  return `${postTime.format(new Date(postedAt))} UTC`;
}

export function reviewRankLabel(rating: YearReviewRating) {
  return `#${rating.rank.toLocaleString("en-US")}`;
}

export function activeDayPercent(data: Pick<YearReview, "activity" | "end">) {
  const days = 1 + (utcDate(data.end).getTime() - utcDate(yearReviewStart).getTime()) / 86_400_000;
  return new Intl.NumberFormat("en-US", { style: "percent", maximumFractionDigits: 1 }).format(
    data.activity.activeDays / days,
  );
}

export function yearReviewShareText(
  data: Pick<YearReview, "profile" | "mutual" | "activity" | "received" | "end">,
  target: Exclude<ShareTarget, "copy">,
  viewerFid?: string,
) {
  const own = viewerFid === data.profile.fid;
  const name = data.profile.username ? `@${data.profile.username}` : `FID ${data.profile.fid}`;
  const heading = own ? `Here is my ${yearReviewYear} in review.` : `${name}’s ${yearReviewYear} in review.`;
  const period = data.end.endsWith("12-31") ? "days" : "days so far";
  const summary = `Active on ${activeDayPercent(data)} of ${period} · ${data.activity.casts.toLocaleString("en-US")} original posts · ${data.received.likes.toLocaleString("en-US")} likes received.`;
  const intro = `${heading}\n\n${summary}`;
  const credit = shareCredit(target);
  const tags: string[] = [];
  if (own && target === "farcaster") {
    const encoder = new TextEncoder();
    for (const { profile } of data.mutual.slice(0, 7)) {
      if (!profile.username || !/^[a-z0-9][a-z0-9.-]{0,62}$/i.test(profile.username)) continue;
      const tag = `@${profile.username}`;
      if (encoder.encode(`${intro}\n\n${sectionNames.people}\n${[...tags, tag].join(" ")}\n\n${credit}`).length > 320)
        break;
      tags.push(tag);
    }
  }
  const mentionLine = tags.length ? `\n\n${sectionNames.people}\n${tags.join(" ")}` : "";
  return formatShareText(`${intro}${mentionLine}\n\n${credit}`, target);
}

export function yearReviewComposerUrl(target: Exclude<ShareTarget, "copy">, text: string, url: string) {
  const compose = new URL(target === "x" ? "https://x.com/intent/post" : "https://farcaster.xyz/~/compose");
  // Farcaster web calls decodeURIComponent again after reading the text query parameter.
  compose.searchParams.set("text", target === "farcaster" ? text.replaceAll("%", "%25") : text);
  compose.searchParams.set(target === "x" ? "url" : "embeds[]", url);
  return compose.toString();
}

export function yearReviewSections(data: YearReview) {
  return [
    {
      title: sectionNames.outgoing,
      kind: "outgoing" as const,
      stats: [
        ["Original casts", data.activity.casts],
        ["Replies sent", data.activity.replies],
        ["Recasts sent", data.activity.recasts],
        ["Likes sent", data.activity.likes],
      ] as [string, number][],
    },
    {
      title: sectionNames.activity,
      kind: "activity" as const,
      stats: [["Active days", data.activity.activeDays]] as [string, number][],
    },
    {
      title: sectionNames.responses,
      kind: "responses" as const,
      post: data.topPost,
      stats: [
        ["Replies received", data.received.replies],
        ["Recasts received", data.received.recasts],
        ["Likes received", data.received.likes],
        ["Distinct people", data.received.people],
      ] as [string, number][],
    },
    {
      title: sectionNames.connections,
      kind: "connections" as const,
      stats: reviewConnectionStats(data.follows),
    },
    {
      title: sectionNames.channels,
      kind: "channels" as const,
      stats: [],
    },
    {
      title: sectionNames.words,
      kind: "words" as const,
      stats: data.words,
    },
    {
      title: sectionNames.people,
      kind: "people" as const,
      description: "The mutual score is the smaller of the two counts, sent and received.",
      stats: [],
      people: data.mutual,
    },
  ];
}

// The ClickHouse score array has a fixed order independent of chapter navigation.
export function ratedReviewStats(data: YearReview) {
  const sections = yearReviewSections(data);
  return (["outgoing", "responses"] as const).flatMap(
    (kind) => sections.find((section) => section.kind === kind)!.stats,
  );
}

export function bestReviewRating(data: YearReview, ratings: Record<string, YearReviewRating> = {}) {
  return ratedReviewStats(data)
    .filter(([label, score]) => score > 0 && ratings[label]?.rank > 0)
    .map(([label]) => ({ label, ...ratings[label] }))
    .sort((a, b) => a.rank - b.rank)[0];
}

export type ReviewRankRow = { metric: number; score: number; rank: number };
export type ReviewFrequency = { score: number; accounts: number };

export function positionRating(rank: number, population: number): YearReviewRating | undefined {
  if (!Number.isSafeInteger(rank) || rank < 1 || rank > population || !Number.isSafeInteger(population)) return;
  return {
    rank,
    topPercent: (100 * rank) / population,
    percentile: (100 * (population - rank)) / Math.max(population - 1, 1),
  };
}

// Frequency tables keep exact ties together. Zero scores do not get a position.
export function frequencyRating(score: number, rows: ReviewFrequency[], population: number) {
  if (!score || !rows.some((r) => Number(r.score) === score)) return;
  const ahead = rows.reduce((n, r) => n + (Number(r.score) > score ? Number(r.accounts) : 0), 0);
  const tied = Number(rows.find((r) => Number(r.score) === score)!.accounts);
  const rating = positionRating(ahead + 1, population);
  if (!rating || ahead + tied > population) return;
  return {
    ...rating,
    topPercent: (100 * (ahead + tied)) / population,
    percentile: (100 * (population - ahead - tied)) / Math.max(population - 1, 1),
  };
}

export function matchedReviewRatings(data: YearReview, ranked: ReviewRankRow[], population: number) {
  const stats: [string, number][] = [
    ...ratedReviewStats(data).slice(0, 7),
    ["Casts and replies", data.activity.casts + data.activity.replies],
    ["Mentions received", data.mentionsReceived ?? 0],
    ...yearReviewSections(data).find((s) => s.kind === "connections")!.stats,
  ];
  const ratings: Record<string, YearReviewRating> = {};
  for (const row of ranked) {
    const stat = stats[Number(row.metric) - 1];
    const rating = positionRating(Number(row.rank), population);
    if (stat && stat[1] > 0 && stat[1] === Number(row.score) && rating) ratings[stat[0]] = rating;
  }
  return ratings;
}

export function hasReviewActivity(data: YearReview) {
  return (
    data.activity.activeDays > 0 ||
    yearReviewSections(data).some((section) => section.stats.some(([, count]) => count > 0))
  );
}
