import { formatShareText, shareCredit, type ShareTarget } from "./share-credit.ts";
import { dateKey, InputError, utcDate, validFid, type Profile } from "./activity.ts";

export const peakPeriods = { "7": "7 days", "28": "4 weeks", "84": "12 weeks", "364": "52 weeks" };
export type PeakPeriod = keyof typeof peakPeriods | "all" | `${number}`;
export type PeakSelection = { user?: string; period: PeakPeriod; type: PeakType; end: string };
export const weekdays = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
export const peakColors = ["#221b2e", "#36244e", "#513473", "#6a4498", "#855dcd", "#a580eb", "#cbb1ff", "#d6ff3f"];
export const hour = (h: number) => String(h).padStart(2, "0");
export const interval = (h: number) => `${hour(h)}:00–${hour((h + 1) % 24)}:00`;
export function peakPeriodLabel(period: PeakPeriod) {
  return period === "all" ? "All time" : (peakPeriods[period as keyof typeof peakPeriods] ?? period);
}
export function peakActor(profile: Profile | null) {
  return profile ? (profile.username ? "@" + profile.username : "FID " + profile.fid) : "Across Farcaster";
}

export const peakEvents = {
  cast: "Casts",
  reply: "Replies",
  like: "Likes",
  recast: "Recasts",
  follow: "Follows",
  unfollow: "Unfollows",
  unlike: "Unlikes",
  unrecast: "Unrecasts",
  cast_delete: "Cast deletions",
};
export const peakTypes = { all: "All activity", engagement: "Engagement", ...peakEvents };
export type PeakType = keyof typeof peakTypes;
type EventType = keyof typeof peakEvents;
export type PeakRow = { dow: number; h: number; action_type: EventType; n: number | string };
export type PeakData = {
  profile: Profile | null;
  years: string[];
  start: string;
  end: string;
  counts: Record<EventType, number[]>;
  coverage: string;
  catchingUp: boolean;
};

const dayMs = 86400000;
export function peakYears(end: string) {
  const last = Number(end.slice(0, 4));
  return Array.from({ length: last - 2020 }, (_, i) => String(last - i));
}
export function isPeakPeriod(period: string, end: string): period is PeakPeriod {
  return (
    Object.hasOwn(peakPeriods, period) ||
    period === "all" ||
    (/^20\d{2}$/.test(period) && period >= "2021" && period <= end.slice(0, 4))
  );
}
export function peakRange(period: string, now = new Date(), anchor?: string) {
  const yesterday = dateKey(new Date(now.getTime() - dayMs));
  const end = anchor ?? yesterday;
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(end) ||
    !Number.isFinite(utcDate(end).getTime()) ||
    dateKey(utcDate(end)) !== end ||
    end < "2021-01-01" ||
    end > yesterday
  )
    throw new InputError("Choose a completed UTC day.");
  if (!isPeakPeriod(period, end)) throw new InputError("Choose a valid period.");
  if (period === "all") return { start: "2021-01-01", end };
  if (period.length === 4) return { start: period + "-01-01", end: period < end.slice(0, 4) ? period + "-12-31" : end };
  return { start: dateKey(new Date(utcDate(end).getTime() - (Number(period) - 1) * dayMs)), end };
}

export function peakSelection(params: URLSearchParams): PeakSelection {
  const period = params.get("period") ?? "28";
  const type = params.get("type") ?? "all";
  const user = params.get("user")?.trim().replace(/^@/, "");
  if (params.get("user") && (!user || (/^\d+$/.test(user) && !validFid(user))))
    throw new InputError("Choose a valid username or FID.");
  if (user && !/^[a-z0-9][a-z0-9.-]{0,62}$/i.test(user)) throw new InputError("Choose a valid username or FID.");
  if (!Object.hasOwn(peakTypes, type)) throw new InputError("Choose a valid action type.");
  const { end } = peakRange(period, new Date(), params.get("end") ?? undefined);
  return { user: user || undefined, period: period as PeakPeriod, type: type as PeakType, end };
}

export function peakParams({ user, period, type, end }: PeakSelection) {
  const params = new URLSearchParams({ period, type, end });
  if (user) params.set("user", user);
  return params.toString();
}

// A leap year, a partial year and all time can contain unequal weekday counts.
export function weekdayOccurrences(start: string, end: string, day: number) {
  const first = utcDate(start);
  const offset = (day - ((first.getUTCDay() + 6) % 7) + 7) % 7;
  return Math.floor(((utcDate(end).getTime() - first.getTime()) / dayMs - offset + 7) / 7);
}

export function combinePeakCounts(parts: PeakData["counts"][]) {
  const result = peakCounts([]);
  for (const part of parts)
    for (const key of Object.keys(peakEvents) as EventType[])
      part[key].forEach((n, i) => {
        result[key][i] += n;
      });
  return result;
}
export function peakCounts(rows: PeakRow[]) {
  const counts = Object.fromEntries(
    Object.keys(peakEvents).map((key) => [key, Array(168).fill(0)]),
  ) as PeakData["counts"];
  for (const { dow, h, action_type, n } of rows) counts[action_type][(dow - 1) * 24 + h] += Number(n);
  return counts;
}

export function peakSummary(counts: PeakData["counts"], type: PeakType) {
  const actions: EventType[] =
    type === "all"
      ? (Object.keys(peakEvents) as EventType[])
      : type === "engagement"
        ? ["reply", "recast", "like"]
        : [type];
  const days = Array<number>(7).fill(0);
  const hours = Array<number>(24).fill(0);
  const slots = Array.from({ length: 168 }, (_, i) => {
    const count = actions.reduce((sum, key) => sum + counts[key][i], 0);
    days[Math.floor(i / 24)] += count;
    hours[i % 24] += count;
    return count;
  });
  const total = days.reduce((a, b) => a + b, 0);
  const peak = Math.max(...slots);
  // Preserve ties and compress spikes without letting a single outlier wash out the week.
  const low = Math.min(...slots);
  const levels = slots.map((n) => {
    if (!n) return 0;
    if (n === peak) return 7;
    return 1 + Math.round(5 * Math.sqrt((n - low) / (peak - low)));
  });
  return { slots, days, hours, levels, total, best: total ? slots.indexOf(peak) : null };
}

export function peakShareText(data: PeakData, selection: PeakSelection, target: ShareTarget, viewer?: string) {
  const { best, slots } = peakSummary(data.counts, selection.type);
  const actor = !data.profile ? "Farcaster" : viewer === data.profile.fid ? "My" : peakActor(data.profile) + "’s";
  const label = peakTypes[selection.type];
  const peak =
    best === null
      ? "No matching activity."
      : `${weekdays[Math.floor(best / 24)]} · ${interval(best % 24)} UTC · ${slots[best].toLocaleString("en-US")} total`;
  return formatShareText(
    `${actor} peak hours · ${label} · ${peakPeriodLabel(selection.period)}\n\n${peak}\n\nCheck yours!\n\n${shareCredit(target)}`,
    target,
  );
}

export type PostingSlot = { dow: number; hour: number; posts: number; responses: number };
export function postingLeaders(rows: PostingSlot[]) {
  const ranked = rows.filter((row) => row.posts >= 3);
  return (ranked.length ? ranked : [...rows])
    .sort(
      (a, b) =>
        (ranked.length ? b.responses / b.posts - a.responses / a.posts : 0) ||
        b.posts - a.posts ||
        a.dow - b.dow ||
        a.hour - b.hour,
    )
    .slice(0, 5);
}
