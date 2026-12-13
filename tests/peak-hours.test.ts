import { test } from "node:test";
import assert from "node:assert/strict";
import {
  postingLeaders,peakCounts,
  combinePeakCounts,
  peakSelection,
  peakParams,
  peakYears,
  peakShareText,
  weekdayOccurrences,
  peakPeriods,
  peakRange,
  peakSummary,
} from "../packages/nextjs/lib/peak-hours.ts";
import { parseLookup } from "../packages/nextjs/lib/lookup-log.ts";

test("peak hours uses complete UTC days and equal weekday counts at year and leap day boundaries", () => {
  assert.deepEqual(peakRange("7", new Date("2027-01-01T03:00:00+07:00")), {
    start: "2026-12-24",
    end: "2026-12-30",
  });
  assert.deepEqual(peakRange("28", new Date("2024-03-01T00:00:00Z")), {
    start: "2024-02-02",
    end: "2024-02-29",
  });
  for (const period of Object.keys(peakPeriods)) {
    const { start, end } = peakRange(period);
    assert.equal(
      (Date.parse(end) - Date.parse(start)) / 86400000 + 1,
      Number(period),
    );
    assert.equal(Number(period) % 7, 0);
  }
  for (const invalid of ["2020", "9999", "0", "365", "__proto__", "7.0"])
    assert.throws(() => peakRange(invalid));
});

test("Monday midnight through Sunday 23 UTC, with separate peak day, hour and slot", () => {
  const counts = peakCounts([
    { dow: 1, h: 0, action_type: "like", n: "11" },
    { dow: 7, h: 23, action_type: "cast", n: "10" },
    { dow: 7, h: 1, action_type: "unlike", n: 9 },
    { dow: 2, h: 1, action_type: "reply", n: 8 },
    { dow: 2, h: 1, action_type: "recast", n: 1 },
  ]);
  const summary = peakSummary(counts, "all");
  assert.equal(summary.slots.length, 168);
  assert.equal(summary.slots[0], 11);
  assert.equal(summary.slots[167], 10);
  assert.equal(summary.best, 0);
  assert.equal(summary.total, 39);
  assert.equal(summary.days[6], 19);
  assert.equal(summary.hours[1], 18);
  assert.equal(summary.levels[0], 7);
  assert.equal(summary.levels[3], 0);
  assert.equal(peakSummary(counts, "engagement").total, 20);
  assert.equal(peakSummary(counts, "cast").best, 167);
  assert.equal(peakSummary(counts, "follow").best, null);
});

test("ties have the same intensity, including a uniform grid", () => {
  const counts = peakCounts([]);
  counts.reply.fill(3);
  const summary = peakSummary(counts, "reply");
  assert.ok(summary.levels.every((n) => n === 7));
  assert.equal(summary.best, 0);
  assert.equal(peakSummary(peakCounts([]), "all").total, 0);
});

test("only personal peak hours lookups with supported periods are logged", () => {
  const body = {
    lookupId: "00000000-0000-4000-8000-000000000001",
    tool: "peak-hours",
    fids: ["366713"],
    period: "28",
    end: "2026-12-12",
  };
  for (const period of [...Object.keys(peakPeriods), "all", "2024", "2026"])
    assert.equal(parseLookup({ ...body, period }).tool, body.tool);
  assert.throws(() => parseLookup({ ...body, period: "30" }));
  assert.throws(() => parseLookup({ ...body, fids: [] }));
  assert.throws(() => parseLookup({ ...body, fids: ["1", "2"] }));
});

test("all time and calendar years use inclusive completed days and retain earlier share cutoffs", () => {
  const now = new Date("2026-12-13T11:00Z");
  assert.deepEqual(peakRange("all", now), {
    start: "2021-01-01",
    end: "2026-12-12",
  });
  assert.deepEqual(peakRange("2024", now), {
    start: "2024-01-01",
    end: "2024-12-31",
  });
  assert.deepEqual(peakRange("2026", now), {
    start: "2026-01-01",
    end: "2026-12-12",
  });
  assert.deepEqual(peakRange("2026", now, "2026-01-01"), {
    start: "2026-01-01",
    end: "2026-01-01",
  });
  assert.deepEqual(peakYears("2024-12-31"), ["2024", "2023", "2022", "2021"]);
  assert.equal(weekdayOccurrences("2024-01-01", "2024-12-31", 0), 53);
  assert.equal(weekdayOccurrences("2024-01-01", "2024-12-31", 2), 52);
  assert.equal(weekdayOccurrences("2026-01-01", "2026-01-01", 0), 0);
  assert.throws(() => peakRange("2027", now));
  assert.throws(() => peakRange("2026", now, "2025-12-31"));
  assert.throws(() => peakRange("all", now, "2026-02-29"));
  assert.throws(() => peakRange("all", now, "2026-12-13"));
});
test("combining archived and live matrices preserves the source and exact per-action totals", () => {
  const old = peakCounts([{ dow: 1, h: 2, action_type: "cast", n: 42 }]);
  const live = peakCounts([
    { dow: 1, h: 2, action_type: "cast", n: 1 },
    { dow: 7, h: 23, action_type: "like", n: 3 },
  ]);
  const full = combinePeakCounts([old, live]);
  assert.equal(full.cast[2], 43);
  assert.equal(full.like[167], 3);
  assert.equal(peakSummary(full, "all").total, 46);
  assert.equal(old.cast[2], 42);
});
test("share filters round-trip a UTC cutoff and X only tags the credit accounts", () => {
  const selection = peakSelection(
    new URLSearchParams(
      "user=366713&period=all&type=engagement&end=2024-12-31",
    ),
  );
  assert.deepEqual(
    peakSelection(new URLSearchParams(peakParams(selection))),
    selection,
  );
  const data = {
    counts: peakCounts([{ dow: 7, h: 23, action_type: "like", n: 3 }]),
    years: ["2024"],
    start: "2021-01-01",
    end: selection.end,
    coverage: "Partial",
    catchingUp: false,
    profile: { username: "person", display_name: null, fid: "366713" },
  };
  const fc = peakShareText(data, selection, "farcaster");
  assert.match(fc, /@person/);
  assert.match(fc, /Sunday · 23:00–00:00 UTC · 3 total/);
  assert.match(
    peakShareText(data, selection, "farcaster", "366713"),
    /^My peak hours/,
  );
  const x = peakShareText(data, selection, "x");
  assert.doesNotMatch(x, /@person/);
  assert.match(x, /@NikolaiLeb with @viniapp_xyz/);
  assert.throws(() => peakSelection(new URLSearchParams("type=constructor")));
  assert.throws(() => peakSelection(new URLSearchParams("user=0")));
});

test("posting time ranks per post, with a low sample fallback",()=>{
 const a={dow:1,hour:13,posts:3,responses:30},b={dow:2,hour:20,posts:8,responses:40},c={dow:3,hour:1,posts:1,responses:999};
 assert.deepEqual(postingLeaders([c,b,a]),[a,b]);
 assert.deepEqual(postingLeaders([c,{...a,posts:2}]),[{...a,posts:2},c]);
 assert.deepEqual(postingLeaders([]),[]);
});
