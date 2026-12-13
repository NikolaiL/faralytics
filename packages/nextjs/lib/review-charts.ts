import { fillDays, summarize, utcDate } from "./activity.ts";
import type { ReviewResult, YearReview } from "./year-review.ts";

export const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const sentMetrics = ["casts", "replies", "recasts", "likes"] as const;
export type SentMetric = (typeof sentMetrics)[number];
export type ClockTotals = Record<SentMetric, number>;

export const calendarLabels = {
  all: ["All actions", "action", "actions"],
  casts: ["Posts", "post", "posts"],
  replies: ["Replies", "reply", "replies"],
  likes: ["Likes", "like", "likes"],
  recasts: ["Recasts", "recast", "recasts"],
  follows: ["Follows", "follow", "follows"],
  unfollows: ["Unfollows", "unfollow", "unfollows"],
  unlikes: ["Unlikes", "unlike", "unlikes"],
  unrecasts: ["Unrecasts", "unrecast", "unrecasts"],
  deletions: ["Post deletions", "deletion", "deletions"],
  profiles: ["Profile updates", "update", "updates"],
  verifications: ["Verifications", "change", "changes"],
  links: ["Link changes", "change", "changes"],
  other: ["Other actions", "action", "actions"],
} as const;
export type CalendarFilter = keyof typeof calendarLabels;
type ActionKey = Exclude<CalendarFilter, "all">;
export type DailyCounts = Record<Exclude<ActionKey, "other">, number> & { actions: number };

// Each series uses the same row order as the sparse days array in the overview.
export function dailySeries(rows: DailyCounts[]) {
  const series = {} as Record<ActionKey, number[]>;
  const remainder = rows.map((row) => Number(row.actions));
  for (const key of Object.keys(calendarLabels) as CalendarFilter[]) {
    if (key === "all" || key === "other") continue;
    series[key] = rows.map((row, i) => {
      const value = Number(row[key]);
      remainder[i] -= value;
      return value;
    });
  }
  series.other = remainder;
  return series;
}

export const clockViews = ["Month", "Hour", "Weekday"] as const;
export type ClockView = (typeof clockViews)[number];
const weekdayNames = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const fullMonths = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
export function clockLabel(view: ClockView, i: number) {
  if (view === "Month") return fullMonths[i];
  if (view === "Hour") return String(i).padStart(2, "0") + ":00 UTC";
  return weekdayNames[i];
}

export type ClockRow = DailyCounts & { day: string; utc_hour: number; hourly: number };
const emptyTotals = (): ClockTotals => ({ casts: 0, replies: 0, recasts: 0, likes: 0 });

// GROUPING(day) distinguishes an hour bucket from a daily row, even at midnight.
export function splitClockRows(rows: ClockRow[]) {
  const days = rows.filter((row) => Number(row.hourly) === 0);
  const hours = Array.from({ length: 24 }, emptyTotals);
  const weekdays = Array.from({ length: 7 }, emptyTotals);
  for (const row of rows) {
    const target = Number(row.hourly) ? hours[row.utc_hour] : weekdays[(utcDate(row.day).getUTCDay() + 6) % 7];
    for (const metric of sentMetrics) target[metric] += Number(row[metric]);
  }
  return { days, hours, weekdays };
}

export function reviewMonths(rows: ({ day: string } & ClockTotals)[], end: string) {
  const months = Array.from({ length: utcDate(end).getUTCMonth() + 1 }, emptyTotals);
  for (const row of rows) {
    if (!row.day.startsWith(end.slice(0, 4) + "-") || row.day > end) continue;
    const month = months[Number(row.day.slice(5, 7)) - 1];
    for (const key of sentMetrics) month[key] += Number(row[key]);
  }
  return months;
}

// Zero-based month indices, with December at 12 and January at 1.
export function clockAngle(index: number, view: ClockView = "Month") {
  if (view === "Hour") return index * 15;
  if (view === "Weekday") return (index * 360) / 7;
  return ((index + 1) % 12) * 30;
}

export function clockSeries<K extends string>(
  buckets: Record<K, number>[],
  metric: K,
  end: string,
  view: ClockView = "Month",
) {
  const last = utcDate(end);
  const partial = view === "Month" && last.getUTCMonth() === new Date(last.getTime() + 86400000).getUTCMonth();
  const values = buckets.map((bucket) => bucket[metric]);
  const max = Math.max(0, ...values);
  const peak = max ? values.indexOf(max) : null;
  return { values, max, peak, partial };
}

export type ResponseClockRow = YearReview["received"] & {
  grouping_id: number;
  month_num: number;
  weekday_num: number;
  utc_hour: number;
};

// GROUPING uses a set bit for each dimension omitted from that group.
// Distinct people are counted independently for the year and every time slot.
export function splitResponseRows(rows: ResponseClockRow[], end: string) {
  const empty = () => ({ likes: 0, replies: 0, recasts: 0, people: 0 });
  const responseClock = {
    Month: Array.from({ length: utcDate(end).getUTCMonth() + 1 }, empty),
    Hour: Array.from({ length: 24 }, empty),
    Weekday: Array.from({ length: 7 }, empty),
  };
  let received = empty();
  for (const row of rows) {
    const values = {
      likes: Number(row.likes),
      replies: Number(row.replies),
      recasts: Number(row.recasts),
      people: Number(row.people),
    };
    switch (Number(row.grouping_id)) {
      case 7:
        received = values;
        break;
      case 3:
        responseClock.Month[row.month_num - 1] = values;
        break;
      case 5:
        responseClock.Hour[row.utc_hour] = values;
        break;
      case 6:
        responseClock.Weekday[row.weekday_num - 1] = values;
        break;
      default:
        throw new Error("Unexpected response time grouping");
    }
  }
  return { received, responseClock };
}

// Responders can send several kinds of reaction. Only events belong in the denominator.
export function responseMix({ likes, replies, recasts }: YearReview["received"]) {
  const total = likes + replies + recasts;
  const rows = [
    ["Likes received", likes],
    ["Replies received", replies],
    ["Recasts received", recasts],
  ] as const;
  let offset = 0;
  const slices = rows.map(([label, count]) => {
    const fraction = total ? count / total : 0;
    const slice = { label, count, fraction, offset };
    offset += fraction;
    return slice;
  });
  return { slices, total };
}

// Keep whole calendar weeks aligned, including weekdays before the first of the month.
export function reviewCalendar(
  { days, end, dailyByType }: Pick<ReviewResult, "days" | "end" | "dailyByType">,
  filter: CalendarFilter = "all",
) {
  const series = filter === "all" ? undefined : dailyByType?.[filter];
  const rows = series ? days.map(({ day }, i) => ({ day, actions: series[i] })) : days;
  const year = end.slice(0, 4);
  const dates = fillDays(rows, year + "-01-01", year + "-12-31", end);
  const groups = Array.from({ length: 12 }, (): typeof dates => []);
  for (const day of dates) groups[Number(day.date.slice(5, 7)) - 1].push(day);
  const months = groups.map((days) => ({
    days,
    offset: utcDate(days[0].date).getUTCDay(),
    ...summarize(days),
  }));
  const busiest = months.reduce((best, m, i) => (m.total > months[best].total ? i : best), 0);
  const { peak, activeDays, longestStreak, total } = summarize(dates);
  return { months, busiest, peak, activeDays, longestStreak, total };
}
