import assert from "node:assert/strict";
import test from "node:test";
import {
  splitClockRows,
  splitResponseRows,
  clockLabel,
  clockAngle,
  dailySeries,
  reviewCalendar,
  clockSeries,
  responseMix,
  reviewMonths,
  sentMetrics,
} from "../packages/nextjs/lib/review-charts.ts";

test("monthly totals retain empty months and only include completed UTC days of the review year", () => {
  const totals = { casts: 4, replies: 3, recasts: 2, likes: 1 };
  const months = reviewMonths(
    ["2025-12-31", "2026-01-01", "2026-01-31", "2026-03-01", "2026-03-02"].map(
      (day) => ({ day, ...totals }),
    ),
    "2026-03-01",
  );
  for (const metric of sentMetrics) {
    const n = totals[metric];
    assert.deepEqual(clockSeries(months, metric, "2026-03-01"), {
      values: [2 * n, 0, n],
      max: 2 * n,
      peak: 0,
      partial: true,
    });
  }
});

test("completed months have no partial flag and an empty year has no peak", () => {
  const end = "2026-12-31";
  const series = clockSeries(reviewMonths([], end), "casts", end);
  assert.deepEqual(series, {
    values: Array(12).fill(0),
    max: 0,
    peak: null,
    partial: false,
  });
  const month = { casts: 0, replies: 2, recasts: 0, likes: 0 };
  const tied = clockSeries([month, month], "replies", "2026-02-28");
  assert.equal(tied.peak, 0);
  assert.equal(tied.partial, false);
});

test("the response ring counts events only, with contiguous arcs and safe zero totals", () => {
  const { slices, total } = responseMix({
    likes: 5,
    replies: 2,
    recasts: 1,
    people: 4,
  });
  assert.equal(total, 8);
  assert.deepEqual(
    slices.map((s) => [s.fraction, s.offset]),
    [
      [0.625, 0],
      [0.25, 0.625],
      [0.125, 0.875],
    ],
  );
  const empty = responseMix({ likes: 0, replies: 0, recasts: 0, people: 0 });
  assert.equal(empty.total, 0);
  assert.ok(empty.slices.every((s) => s.offset === 0 && s.fraction === 0));
});

test("calendar weeks align to UTC Sundays and share the year's peak across months", () => {
  const { months, busiest, peak } = reviewCalendar({
    days: [
      { day: "2026-01-31", actions: 14 },
      { day: "2026-02-01", actions: 10 },
      { day: "2026-02-02", actions: 10 },
      { day: "2026-02-04", actions: 800 },
    ],
    end: "2026-02-03",
  });
  assert.equal(months.length, 12);
  assert.equal(months.flatMap((m) => m.days).length, 365);
  assert.deepEqual(
    months.slice(0, 2).map((m) => m.offset),
    [4, 0],
  );
  assert.equal(busiest, 1);
  assert.equal(peak, 14);
  assert.equal(months[1].total, 20);
  assert.equal(months[1].peakDate, "2026-02-01");
  assert.equal(months[1].activeDays, 2);
  assert.equal(months[1].elapsedDays, 3);
  assert.equal(months[1].days[2].future, false);
  assert.equal(months[1].days[3].future, true);
  assert.equal(months[2].elapsedDays, 0);
});

test("empty months and ties have deterministic summaries", () => {
  const { months, busiest } = reviewCalendar({
    days: ["2026-05-01", "2026-08-01"].map((day) => ({ day, actions: 12 })),
    end: "2026-12-31",
  });
  assert.equal(months[0].peakDate, null);
  assert.equal(months[0].total, 0);
  assert.equal(months[11].elapsedDays, 31);
  assert.equal(busiest, 4);
});

test("calendar months sit at matching clock hours, including December at the top", () => {
  assert.deepEqual(
    Array.from({ length: 12 }, (_, i) => clockAngle(i)),
    [30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330, 0],
  );
});

test("filtering a recap recalculates streaks across month boundaries, peaks and yearly activity", () => {
  const days = [
    "2026-01-30",
    "2026-01-31",
    "2026-02-01",
    "2026-02-02",
    "2026-02-03",
  ].map((day, i) => ({ day, actions: [10, 1, 3, 2, 8][i] }));
  const dailyByType = dailySeries(
    days.map(({ actions }, i) => ({
      actions,
      casts: [10, 0, 0, 2, 0][i],
      likes: [0, 1, 3, 0, 0][i],
      replies: 0,
      recasts: 0,
      follows: 0,
      unfollows: 0,
      unlikes: 0,
      unrecasts: 0,
      deletions: 0,
      profiles: 0,
      verifications: 0,
      links: 0,
    })),
  );
  assert.deepEqual(dailyByType.other, [0, 0, 0, 0, 8]);
  const data = { days, dailyByType, end: "2026-02-02" };
  const all = reviewCalendar(data);
  assert.equal(all.total, 16);
  assert.equal(all.longestStreak, 4);
  const likes = reviewCalendar(data, "likes");
  assert.equal(likes.total, 4);
  assert.equal(likes.activeDays, 2);
  assert.equal(likes.longestStreak, 2);
  assert.equal(likes.busiest, 1);
  assert.equal(likes.peak, 3);
  assert.equal(likes.months[1].peakDate, "2026-02-01");
  assert.equal(likes.months[1].elapsedDays, 2);
  assert.equal(reviewCalendar(data, "casts").longestStreak, 1);
  assert.equal(reviewCalendar(data, "replies").total, 0);
});

test("the clock separates midnight from daily totals, adds weekdays in UTC and fills inactive hours", () => {
  const base = {
    actions: 0,
    casts: 0,
    replies: 0,
    likes: 0,
    recasts: 0,
    follows: 0,
    unfollows: 0,
    unlikes: 0,
    unrecasts: 0,
    deletions: 0,
    profiles: 0,
    verifications: 0,
    links: 0,
    hourly: 0,
    utc_hour: 0,
  };
  const { days, hours, weekdays } = splitClockRows([
    { ...base, day: "2026-01-04", actions: 3, casts: 2, replies: 1 },
    { ...base, day: "2026-01-05", actions: 2, recasts: 1, likes: 1 },
    { ...base, day: "2026-01-11", actions: 1, casts: 1 },
    { ...base, day: "1970-01-01", hourly: 1, actions: 3, casts: 2, likes: 1 },
    {
      ...base,
      day: "1970-01-01",
      hourly: 1,
      utc_hour: 23,
      actions: 3,
      casts: 1,
      replies: 1,
      recasts: 1,
    },
  ]);
  assert.equal(days.length, 3);
  assert.equal(hours.length, 24);
  assert.equal(weekdays.length, 7);
  assert.equal(hours[0].casts, 2);
  assert.equal(hours[1].casts, 0);
  assert.equal(weekdays[0].likes, 1);
  assert.equal(weekdays[6].casts, 3);
  assert.equal(
    clockSeries(hours, "casts", "2026-01-11", "Hour").partial,
    false,
  );
  assert.equal(clockSeries(weekdays, "casts", "2026-01-11", "Weekday").peak, 6);
  for (const key of sentMetrics) {
    const expected = days.reduce((sum, day) => sum + day[key], 0);
    for (const buckets of [hours, weekdays, reviewMonths(days, "2026-01-11")]) {
      assert.equal(
        buckets.reduce((sum, b) => sum + b[key], 0),
        expected,
      );
    }
  }
  assert.deepEqual(
    [0, 6, 12, 18].map((i) => clockAngle(i, "Hour")),
    [0, 90, 180, 270],
  );
  assert.equal(clockLabel("Hour", 0), "00:00 UTC");
  assert.equal(clockLabel("Weekday", 0), "Monday");
  assert.equal(clockLabel("Weekday", 6), "Sunday");
});

test("response clock treats midnight as an hour and never sums unique people across buckets", () => {
  const row = {
    month_num: 0,
    weekday_num: 0,
    utc_hour: 0,
    likes: 2,
    replies: 1,
    recasts: 1,
    people: 2,
  };
  const { received, responseClock } = splitResponseRows(
    [
      { ...row, grouping_id: 5 },
      { ...row, grouping_id: 3, month_num: 1 },
      { ...row, grouping_id: 6, weekday_num: 7 },
      { ...row, grouping_id: 7, likes: 4, replies: 2, recasts: 2, people: 3 },
      { ...row, grouping_id: 5, utc_hour: 23 },
      { ...row, grouping_id: 3, month_num: 2 },
      { ...row, grouping_id: 6, weekday_num: 1 },
    ],
    "2026-02-04",
  );
  assert.deepEqual(received, { likes: 4, replies: 2, recasts: 2, people: 3 });
  assert.equal(responseClock.Month.length, 2);
  assert.equal(responseClock.Weekday.length, 7);
  assert.equal(responseClock.Hour.length, 24);
  assert.equal(responseClock.Hour[0].likes, 2);
  assert.equal(responseClock.Hour[1].people, 0);
  assert.equal(responseClock.Weekday[6].recasts, 1);
  assert.equal(responseClock.Weekday[0].replies, 1);
  for (const slots of Object.values(responseClock)) {
    assert.equal(
      slots.reduce((s, r) => s + r.people, 0),
      4,
    );
    for (const key of ["likes", "replies", "recasts"] as const)
      assert.equal(
        slots.reduce((s, r) => s + r[key], 0),
        received[key],
      );
  }
  const empty = splitResponseRows([], "2026-01-01");
  assert.equal(empty.received.people, 0);
  assert.equal(empty.responseClock.Month.length, 1);
  assert.equal(
    clockSeries(empty.responseClock.Hour, "likes", "2026-01-01", "Hour").peak,
    null,
  );
});
