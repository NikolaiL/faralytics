import { dateKey, InputError, utcDate, type Profile } from "./activity.ts";
import type { summarizeChannels } from "./year-review-channels.ts";
import { formatShareText, shareCredit, type ShareTarget } from "./share-credit.ts";

export const yearReviewYear = "2026";
export const yearReviewStart = `${yearReviewYear}-01-01`;
export const yearReviewMutualTitle = "The Magnificent Seven";
export type YearReviewRating = { rank: number; percentile: number; topPercent: number };
export type YearReview = {
  profile: Profile;
  end: string;
  ratings?: Record<string, YearReviewRating>;
  days: { day: string; actions: number }[];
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

export const topPercentFormat = { style: "percent", maximumSignificantDigits: 1 } as const;
const topPercent = new Intl.NumberFormat("en-US", topPercentFormat);

export function reviewRankLabel(rating: YearReviewRating) {
  return `#${rating.rank.toLocaleString("en-US")} · Top ${topPercent.format(rating.topPercent / 100)}`;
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
      if (encoder.encode(`${intro}\n\nMy Magnificent Seven\n${[...tags, tag].join(" ")}\n\n${credit}`).length > 320)
        break;
      tags.push(tag);
    }
  }
  const mentionLine = tags.length ? `\n\nMy Magnificent Seven\n${tags.join(" ")}` : "";
  return formatShareText(`${intro}${mentionLine}\n\n${credit}`, target);
}

export function yearReviewSections(data: YearReview) {
  return [
    {
      title: "What you did",
      kind: "outgoing" as const,
      stats: [
        ["Original casts", data.activity.casts],
        ["Replies sent", data.activity.replies],
        ["Recasts sent", data.activity.recasts],
        ["Likes sent", data.activity.likes],
      ] as [string, number][],
    },
    {
      title: "How people responded",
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
      title: "How you’ve connected",
      kind: "connections" as const,
      stats: [
        ["People you followed", data.follows.followed],
        ["People you unfollowed", data.follows.unfollowed],
        ["People who followed you", data.follows.followedYou],
        ["People who unfollowed you", data.follows.unfollowedYou],
      ] as [string, number][],
    },
    {
      title: "Your channels",
      kind: "channels" as const,
      stats: [],
    },
    {
      title: "Your words",
      kind: "words" as const,
      stats: data.words,
    },
    {
      title: yearReviewMutualTitle,
      kind: "people" as const,
      description: "Your mutual score is the lower of your sent and received interaction counts.",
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
    .filter(([label, score]) => score > 0 && ratings[label]?.topPercent > 0)
    .map(([label]) => ({ label, ...ratings[label] }))
    .sort((a, b) => a.topPercent - b.topPercent)[0];
}

export type ReviewRankRow = YearReviewRating & { metric: number; score: number };
export function matchedReviewRatings(data: YearReview, ranked: ReviewRankRow[]) {
  const stats = ratedReviewStats(data);
  const ratings: Record<string, YearReviewRating> = {};
  for (const row of ranked) {
    const stat = stats[Number(row.metric) - 1];
    if (stat && stat[1] === Number(row.score)) {
      ratings[stat[0]] = {
        rank: Number(row.rank),
        percentile: Number(row.percentile),
        topPercent: Number(row.topPercent),
      };
    }
  }
  return ratings;
}

export function hasReviewActivity(data: YearReview) {
  return (
    data.activity.activeDays > 0 ||
    yearReviewSections(data).some((section) => section.stats.some(([, count]) => count > 0))
  );
}
