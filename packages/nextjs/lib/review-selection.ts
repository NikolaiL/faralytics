import { InputError } from "./activity.ts";
import {
  calendarLabels,
  clockLabel,
  clockSeries,
  clockViews,
  reviewCalendar,
  sentMetrics,
  type ClockView,
  type CalendarFilter,
} from "./review-charts.ts";
import { formatShareText, shareCredit, type ShareTarget } from "./share-credit.ts";
import { sectionNames, type ReviewResult } from "./year-review.ts";

export const chapters = ["outgoing", "activity", "responses", "connections", "channels", "words", "people"] as const;
export type Chapter = (typeof chapters)[number];
export const receivedMetrics = ["likes", "replies", "recasts", "people"] as const;
export const receivedLabels = {
  likes: "Likes received",
  replies: "Replies received",
  recasts: "Recasts received",
  people: "Distinct people",
};
export const sentLabels = {
  casts: "Original casts",
  replies: "Replies sent",
  recasts: "Recasts sent",
  likes: "Likes sent",
};
export type ClockMetric = keyof typeof sentLabels | keyof typeof receivedLabels;
export type ClockSelection = { metric: ClockMetric; view: ClockView; chosen: number | null; mix: boolean };
export type CalendarSelection = { filter: CalendarFilter; chosen: number | null };
export type SectionSelection =
  | ({ chapter: "outgoing" | "responses" } & ClockSelection)
  | ({ chapter: "activity" } & CalendarSelection)
  | { chapter: Exclude<Chapter, "outgoing" | "responses" | "activity"> };
export function initialSection(chapter: Chapter): SectionSelection {
  if (chapter === "activity") return { chapter, filter: "all", chosen: null };
  if (chapter === "outgoing" || chapter === "responses")
    return { chapter, metric: chapter === "outgoing" ? "casts" : "likes", view: "Month", chosen: null, mix: false };
  return { chapter };
}
function invalid(): never {
  throw new InputError("Choose a valid recap chapter and filter.");
}
export function parseSection(input: Record<string, unknown>, end: string): SectionSelection | undefined {
  const { chapter, metric, view, slot } = input;
  if (chapter === undefined) return;
  if (typeof chapter !== "string" || !chapters.some((k) => k === chapter)) return invalid();
  const selection = initialSection(chapter as Chapter);
  if (!("chosen" in selection)) {
    if (metric !== undefined || slot !== undefined || view !== undefined) invalid();
    return selection;
  }
  const month = Number(end.slice(5, 7));
  if (selection.chapter === "activity") {
    if (view !== undefined && view !== "month" && view !== "year") invalid();
    if (metric !== undefined) {
      if (typeof metric !== "string" || !Object.hasOwn(calendarLabels, metric)) invalid();
      selection.filter = metric as CalendarFilter;
    }
    if ((slot !== undefined && view === "year") || (view === "month" && slot === undefined)) invalid();
  } else {
    if (view === "mix" && selection.chapter === "responses" && metric === undefined && slot === undefined)
      return { ...selection, mix: true };
    if (view !== undefined) {
      const mode = clockViews.find((mode) => mode.toLowerCase() === view);
      if (!mode) invalid();
      selection.view = mode;
    }
    if (metric !== undefined) {
      const allowed: readonly string[] = selection.chapter === "responses" ? receivedMetrics : sentMetrics;
      if (typeof metric !== "string" || !allowed.includes(metric)) invalid();
      selection.metric = metric as ClockMetric;
    }
  }
  // Dates in URLs use Jan=1, Monday=1 and midnight=0.
  if (slot !== undefined) {
    if (typeof slot !== "string" || !/^([0-9]|1[0-9]|2[0-3])$/.test(slot)) invalid();
    const mode = selection.chapter === "activity" ? "Month" : selection.view;
    const index = Number(slot) - (mode === "Hour" ? 0 : 1);
    if (index < 0 || index >= (mode === "Month" ? month : mode === "Hour" ? 24 : 7)) invalid();
    selection.chosen = index;
  }
  return selection;
}
export function sectionQuery(s: SectionSelection) {
  const p = new URLSearchParams({ chapter: s.chapter });
  if ("chosen" in s) {
    if ("mix" in s && s.mix) {
      p.set("view", "mix");
      return p.toString();
    }
    const calendar = s.chapter === "activity";
    const view = calendar ? (s.chosen === null ? "year" : "month") : s.view.toLowerCase();
    p.set("metric", calendar ? s.filter : s.metric);
    p.set("view", view);
    if (s.chosen !== null) p.set("slot", String(s.chosen + (view === "hour" ? 0 : 1)));
  }
  return p.toString();
}
export function readSectionQuery(query: string, end: string) {
  const p = new URLSearchParams(query);
  for (const key of ["chapter", "metric", "view", "slot"]) if (p.getAll(key).length > 1) invalid();
  return parseSection(Object.fromEntries(p), end);
}
export function clockSnapshot(data: ReviewResult, s: ClockSelection & { chapter: "outgoing" | "responses" }) {
  const incoming = s.chapter === "responses";
  const buckets = incoming
    ? data.responseClock?.[s.view]
    : { Month: data.months, Hour: data.hours, Weekday: data.weekdays }[s.view];
  if (!buckets?.length) throw new InputError("This chart is unavailable.");
  const { values, peak, max, partial } = clockSeries(
    buckets as Record<ClockMetric, number>[],
    s.metric,
    data.end,
    s.view,
  );
  const slot = s.chosen ?? peak ?? 0;
  const label = incoming
    ? receivedLabels[s.metric as keyof typeof receivedLabels]
    : sentLabels[s.metric as keyof typeof sentLabels];
  const total = incoming
    ? data.received[s.metric as keyof typeof receivedLabels]
    : data.activity[s.metric as keyof typeof sentLabels];
  return { values, peak, max, partial, slot, label, total, caption: clockLabel(s.view, slot), value: values[slot] };
}
// Immutable NFT metadata includes the displayed series and UTC cutoff only.
// Do not persist empty placeholders for chapters skipped during preparation.
export function sectionSnapshot(data: ReviewResult, s: SectionSelection) {
  const base = { profile: data.profile, end: data.end, coverage: data.coverage };
  switch (s.chapter) {
    case "outgoing":
    case "responses": {
      if (s.mix) return { ...base, received: data.received };
      const snap = clockSnapshot(data, s);
      return { ...base, ...snap, rank: data.ratings?.[snap.label]?.rank };
    }
    case "activity": {
      const cal = reviewCalendar(data, s.filter);
      const selected = s.chosen === null ? cal.months : [cal.months[s.chosen]];
      return {
        ...base,
        days: selected.flatMap((m) => m.days.filter((d) => !d.future).map(({ date, actions }) => ({ date, actions }))),
      };
    }
    case "people":
      return { ...base, mutual: data.mutual };
    case "connections":
      return { ...base, follows: data.follows, ratings: data.ratings };
    case "channels":
      return { ...base, channels: data.channels, channelRanks: data.channelRanks };
    case "words":
      return { ...base, words: data.words };
  }
}
export function sectionHeading(s: SectionSelection) {
  if (s.chapter === "activity")
    return calendarLabels[s.filter][0] + " · " + (s.chosen === null ? "Calendar" : clockLabel("Month", s.chosen));
  if (s.chapter === "outgoing" || s.chapter === "responses") {
    if (s.mix) return "Response mix";
    const label =
      s.chapter === "responses"
        ? receivedLabels[s.metric as keyof typeof receivedLabels]
        : sentLabels[s.metric as keyof typeof sentLabels];
    return label + " · " + (s.chosen === null ? s.view : clockLabel(s.view, s.chosen));
  }
  return sectionNames[s.chapter];
}
const count = (n: number) => n.toLocaleString("en-US");
export function sectionText(
  data: ReviewResult,
  s: SectionSelection,
  target: Exclude<ShareTarget, "copy">,
  viewer?: string,
) {
  const own = viewer === data.profile.fid;
  const who = own ? "My" : (data.profile.username ? "@" + data.profile.username : "FID " + data.profile.fid) + "’s";
  let detail = "";
  switch (s.chapter) {
    case "outgoing":
    case "responses": {
      if (s.mix)
        detail =
          count(data.received.likes) +
          " likes · " +
          count(data.received.replies) +
          " replies · " +
          count(data.received.recasts) +
          " recasts received";
      else {
        const snap = clockSnapshot(data, s);
        detail =
          snap.label +
          " by " +
          s.view.toLowerCase() +
          " · " +
          count(snap.total) +
          " in total\n" +
          snap.caption +
          " · " +
          count(snap.value);
      }
      break;
    }
    case "activity": {
      const cal = reviewCalendar(data, s.filter),
        m = s.chosen === null ? cal : cal.months[s.chosen];
      detail =
        sectionHeading(s) +
        " · " +
        count(m.total) +
        "\n" +
        count(m.activeDays) +
        " active days · " +
        count(m.longestStreak) +
        "-day longest streak";
      break;
    }
    case "connections":
      detail =
        "New followers · " + count(data.follows.followedYou) + "\nAccounts followed · " + count(data.follows.followed);
      break;
    case "channels":
      detail =
        count(data.channels?.posts ?? 0) + " original posts across " + count(data.channels?.count ?? 0) + " channels";
      break;
    case "words":
      detail =
        "Most-used words · " +
        data.words
          .slice(0, 3)
          .map(([word]) => word)
          .join(" · ");
      break;
    case "people": {
      detail = (own ? sectionNames.people : "The Magnificent Seven") + " · most two-way interactions";
      if (own && target === "farcaster")
        for (const { profile } of data.mutual.slice(0, 7)) {
          if (!profile.username || !/^[a-z0-9][a-z0-9.-]{0,62}$/i.test(profile.username)) continue;
          const next = detail + (detail.includes("@") ? " " : "\n") + "@" + profile.username;
          if (new TextEncoder().encode(next).length <= 210) detail = next;
        }
    }
  }
  return formatShareText(who + " 2026 on Farcaster\n\n" + detail + "\n\n" + shareCredit(target), target);
}
