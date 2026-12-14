import assert from "node:assert/strict";
import test from "node:test";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";
import * as sql from "../packages/nextjs/lib/year-review-queries.ts";
import * as selections from "../packages/nextjs/lib/review-selection.ts";
import * as review from "../packages/nextjs/lib/year-review.ts";
import * as activity from "../packages/nextjs/lib/activity.ts";
import * as cloudLayout from "../packages/nextjs/lib/word-cloud-layout.ts";
import * as ogLayout from "../packages/nextjs/lib/og-layout.ts";
import { formatYearReviewPostTime, yearReviewEnd, yearReviewPath, yearReviewShareText, yearReviewVisualSeed } from "../packages/nextjs/lib/year-review.ts";

test("year review uses complete UTC days and stops at the end of 2026", () => {
  const now = new Date("2026-11-08T00:10:00Z");
  assert.equal(yearReviewEnd(undefined, now), "2026-11-07");
  assert.equal(yearReviewEnd("2026-01-01", now), "2026-01-01");
  assert.equal(yearReviewEnd(undefined, new Date("2027-02-01T00:00:00Z")), "2026-12-31");

  for (const input of ["2025-12-31", "2026-02-29", "2026-2-01", "2026-11-08", "2027-01-01", 2026]) {
    assert.throws(() => yearReviewEnd(input, now), /completed UTC day/);
  }
  assert.equal(
    yearReviewPath("18446744073709551615"),
    "/year-in-review?user=18446744073709551615",
  );
});

const require = createRequire(new URL("../packages/nextjs/package.json", import.meta.url));
const ts = require("typescript");
function moduleFrom(path: string, mocks: Record<string, unknown>, env: Record<string, string> = {}, globals: Record<string, unknown> = {}) {
  const code = ts.transpileModule(readFileSync(new URL(`../packages/nextjs/${path}`, import.meta.url), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const module = { exports: {} as any };
  runInNewContext(code, {
    module, exports: module.exports, Buffer, URL, URLSearchParams, Response, ReadableStream, TextEncoder, ...globals,
    process: { env: { YEAR_REVIEW_PASSWORD: "test password", YEAR_REVIEW_SHARE_SECRET: "test signing key", ...env } },
    require: (id: string) => id === "~~/lib/review-selection" ? selections : Object.hasOwn(mocks, id) ? mocks[id] : require(id),
  });
  return module.exports;
}

const shares = moduleFrom("lib/year-review-share.ts", {
  "server-only": {}, "~~/lib/activity": activity, "~~/lib/year-review": review,
});

test("public review needs no cookies or new signatures and embeds generic and personal artwork", async () => {
  const env = { VERCEL_ENV: "production", YEAR_REVIEW_ENABLED: "1" };
  const access = moduleFrom("lib/year-review-access.ts", { "server-only": {}, "next/headers": {} }, env);
  assert.equal(await access.yearReviewAccess(), "allowed");
  assert.equal(await access.unlockYearReview("test password", true), false);
  const publicShares = moduleFrom("lib/year-review-share.ts", {
    "server-only": {}, "~~/lib/activity": activity, "~~/lib/year-review": review,
  }, env);
  assert.equal(publicShares.protectedYearReviewSharePath("366713", "2026-11-07"), undefined);
  const page = moduleFrom("app/year-in-review/page.tsx", {
    "~~/styles/year-review.css": {}, "~~/components/YearReviewExplorer": {}, "~~/components/YearReviewFireworks": {},
    "~~/lib/year-review": review, "~~/lib/year-review-share": publicShares, "~~/lib/year-review-access": access,
  }, env);
  const query = "chapter=outgoing&metric=likes&view=hour&slot=0";
  const props = { searchParams: Promise.resolve({ user: "366713", ...Object.fromEntries(new URLSearchParams(query)) }) };
  assert.equal((await page.default(props)).props.initialSection.chosen, 0);
  const metadata = await page.generateMetadata(props);
  const miniapp = JSON.parse(metadata.other["fc:miniapp"]);
  for (const href of [miniapp.imageUrl, miniapp.button.action.url, metadata.twitter.images[0], metadata.openGraph.url]) {
    const url = new URL(href);
    assert.equal(url.searchParams.get("user"), "366713");
    assert.equal(selections.sectionQuery(selections.readSectionQuery(url.search, "2026-12-12")!), query);
  }
  for (const params of [{}, { fid: "366713" }, { user: "366713" }]) {
    const user = params.fid || params.user || null;
    const props = { searchParams: Promise.resolve(params) };
    assert.equal((await page.default(props)).props.initialUser, user || "");
    const metadata = await page.generateMetadata(props);
    for (const tag of ["fc:miniapp", "fc:frame"]) {
      const embed = JSON.parse(metadata.other[tag]);
      assert.equal(embed.imageUrl, metadata.openGraph.images[0].url);
      const launch = new URL(embed.button.action.url);
      assert.equal(launch.pathname + launch.search, user ? "/year-in-review?user=366713" : "/year-in-review");
    }
    for (const [format, image] of [["farcaster", metadata.openGraph.images[0].url], ["x", metadata.twitter.images[0]]]) {
      const url = new URL(image);
      assert.equal(url.pathname, `/api/og/year-in-review/${format}.png`);
      assert.equal(url.searchParams.get("user"), user);
      assert.equal(url.searchParams.get("end"), user ? yearReviewEnd(undefined) : null);
    }
  }
});

test("live review share URLs retain their signed artwork cutoff without an end parameter", async () => {
  const end = "2026-11-07";
  const path = shares.protectedYearReviewSharePath("366713", end);
  const url = new URL(path, "https://example.com");
  const token = url.searchParams.get("share");
  const timestamp = url.searchParams.get("ts");
  assert.equal(url.searchParams.has("end"), false);
  assert.equal(shares.protectedYearReviewShareEnd(token), end);
  assert.equal(shares.isProtectedYearReviewShare("366713", end, timestamp, token), true);
  assert.equal(shares.isProtectedYearReviewShare("37", end, timestamp, token), false);
  assert.equal(shares.isProtectedYearReviewShare("366713", end, "1794000000000", token), false);
  assert.equal(shares.isProtectedYearReviewShare("366713", "2026-11-08", timestamp, token), false);
  assert.equal(shares.isProtectedYearReviewShare("366713", "2026-11-08", timestamp, token.replace(end, "2026-11-08")), false);
  const legacy = createHmac("sha256", "test signing key")
    .update(JSON.stringify(["year-review-preview-v1", "366713", end, timestamp])).digest("hex");
  assert.equal(shares.isProtectedYearReviewShare("366713", end, timestamp, legacy), true);

  const page = moduleFrom("app/year-in-review/page.tsx", {
    "~~/styles/year-review.css": {}, "next/navigation": {}, "~~/components/YearReviewExplorer": {}, "~~/components/YearReviewFireworks": {},
    "~~/lib/year-review": review, "~~/lib/year-review-share": shares,
    "~~/lib/year-review-access": { yearReviewIsPublic: () => false },
  });
  for (const share of [token, legacy]) {
    const metadata = await page.generateMetadata({ searchParams: Promise.resolve({
      user: "366713", end, ts: timestamp, share,
    }) });
    const canonical = new URL(metadata.openGraph.url);
    assert.equal(canonical.searchParams.has("end"), false);
    assert.equal(shares.protectedYearReviewShareEnd(canonical.searchParams.get("share")), end);
    for (const image of [metadata.openGraph.images[0].url, metadata.twitter.images[0]])
      assert.equal(new URL(image).searchParams.get("end"), end);
    const embed = JSON.parse(metadata.other["fc:miniapp"]);
    const launch = new URL(embed.button.action.url);
    assert.equal(launch.searchParams.has("end"), false);
    assert.equal(launch.searchParams.has("share"), false);
  }
  const invalid = await page.generateMetadata({ searchParams: Promise.resolve({
    user: "37", ts: timestamp, share: token,
  }) });
  assert.equal(invalid.openGraph, undefined);
});

test("legacy end parameters cannot pin the interactive review to an old date", async () => {
  let queriedEnd: string | undefined;
  const route = moduleFrom("app/api/year-in-review/route.ts", {
    "~~/lib/activity": activity, "~~/lib/data": { resolveAccount: async () => "366713" },
    "~~/lib/year-review": review, "~~/lib/year-review-share": shares,
    "~~/lib/year-review-access": { yearReviewAccess: async () => "allowed" },
    "~~/lib/year-review-data": {
      readYearReview: async (_fid: string, end: string) => { queriedEnd = end; return { end }; },
    },
    "~~/utils/reportServerError": { withErrorReporting: (_: unknown, fn: unknown) => fn, reportServerError: () => {} },
  });
  const response = await route.GET({ nextUrl: new URL("https://example.com/api/year-in-review?user=366713&end=2026-01-01") });
  assert.equal(queriedEnd, review.yearReviewEnd(undefined));
  assert.equal(response.status, 200);
  assert.equal((await response.json()).end, queriedEnd);
});

test("both social images use the slide's forty words and rank three stats without active days", async () => {
  const selections: unknown[][] = [];
  const og = moduleFrom("components/YearReviewOg.tsx", {
    "~~/components/YearReviewSquare": {},
    "~~/components/OgLogo": {}, "~~/components/YearReviewFireworks": {},
    "~~/lib/year-review": review, "~~/lib/word-cloud-layout": cloudLayout,
    "~~/lib/year-review-data": { loadYearReviewAvatars: async () => [] },
    "~~/lib/word-cloud-artwork": { renderWordCloud: async (words: unknown[]) => { selections.push(words); return Buffer.from("png"); } },
  });
  const words = Array.from({ length: 60 }, (_, index) => [`word${index}`, 100 - index]);
  const data = {
    words, profile: { fid: "37" }, mutual: [], activity: { casts: 9, replies: 8, activeDays: 319 },
    received: { likes: 66 },
    ratings: {
      "Original casts": { rank: 1, topPercent: 0.01 },
      "Replies sent": { rank: 12, topPercent: 0.1 },
      "Likes received": { rank: 3456, topPercent: 2 },
    },
  };
  function content(node: any): string {
    if (Array.isArray(node)) return node.map(content).join(" ");
    if (node?.props) return content(node.props.children);
    return String(node ?? "");
  }
  for (const height of [600, 800]) {
    const element = await og.prepareYearReviewOg(data, height);
    const text = content(element.type(element.props));
    assert.match(text, /9 Original casts #1\b/);
    assert.match(text, /8 Replies sent #12\b/);
    assert.match(text, /66 Likes received #3,456\b/);
    assert.doesNotMatch(text, /active days|Top [0-9.]+%/i);
  }
  assert.equal(selections.length, 2);
  for (const selection of selections) assert.deepEqual(selection, words.slice(0, cloudLayout.cloudCanvasWordLimit));
});

test("square artwork uses the Activity daily grid and masks dates after its cutoff", async () => {
  const square = moduleFrom("components/YearReviewSquare.tsx", {
    "~~/components/OgLogo": {}, "~~/components/YearReviewFireworks": {},
    "~~/lib/year-review": review, "~~/lib/activity": activity, "~~/lib/og-layout": ogLayout,
    "~~/lib/word-cloud-layout": cloudLayout, "~~/lib/word-cloud-artwork": {},
    "~~/lib/year-review-data": { loadYearReviewAvatars: async () => [] },
  });
  const data = {
    profile: { fid: "37", username: "example" }, end: "2026-02-01", words: [], topPost: null,
    mutual: Array.from({length:7}, (_,i)=>({profile:{fid:String(i+1)}, mutual:10-i})),
    ratings: { "Active days": {rank: 317, topPercent: 0.04} },
    activity: { casts: 1, replies: 0, recasts: 0, likes: 0, activeDays: 1, longestStreak: 1 },
    received: { replies: 0, recasts: 0, likes: 0, people: 0 },
    follows: { followed: 0, unfollowed: 0, followedYou: 0, unfollowedYou: 0 },
  };
  const tree = await square.prepareYearReviewSquare({...data, days: [
    { day: "2026-01-01", actions: 10 }, { day: "2026-02-02", actions: 99999 },
  ]});
  const rectangles: any[] = [];
  const portraits: number[] = [];
  const text: string[] = [];
  function visit(node: any) {
    if (Array.isArray(node)) return node.forEach(visit);
    if (!node || typeof node !== "object") return;
    if (node.type === "span") text.push([node.props.children].flat().filter(v => typeof v === "string").join(""));
    if (node.type === "rect") rectangles.push(node);
    if (node.type === square.Portrait) portraits.push(node.props.size);
    visit(node.props?.children);
  }
  visit(tree);
  assert.deepEqual(portraits, Array(8).fill(88));
  assert.ok(text.includes("My Magnificent Seven"));
  assert.ok(text.includes("People I interacted with most"));
  assert.ok(text.includes("#317"));
  assert.doesNotMatch(text.join(" "), /Top [0-9.]+%/);
  assert.ok(text.includes("Active days · 3.1%"));
  assert.ok(!text.some(s => /longest streak/i.test(s)));
  assert.equal(rectangles.length, 365);
  const january = rectangles.find(node => node.key === "2026-01-01");
  assert.equal(january.props.x, 0);
  assert.equal(january.props.y, 4 * ogLayout.ogChartLayout(53).step);
  assert.equal(january.props.width, january.props.height);
  assert.equal(january.props.fill, activity.PURPLES[4]);
  assert.equal(rectangles.find(node => node.key === "2026-01-02").props.fill, activity.PURPLES[0]);
  assert.equal(rectangles.find(node => node.key === "2026-02-02").props.fill, "#14111c");
});

test("top post time is shown in UTC even when its source time has an offset", () => {
  assert.match(formatYearReviewPostTime("2026-11-08T05:11:00+05:30"), /^Nov 7, 2026, 11:41\sPM UTC$/);
});

test("Farcaster self-shares mention up to seven peers and X keeps only its credit tags", () => {
  const data = {
    profile: { fid: "366713", username: "nikolaii.eth", display_name: null }, end:"2026-12-11",
    activity: { casts: 880, replies: 801, recasts: 324, likes: 1862, activeDays: 319, longestStreak: 96 },
    received: { likes: 10975, replies: 2165, recasts: 1148, people: 2825 },
    words: [["farcaster", 20]] as [string, number][],
    mutual: Array.from({ length: 8 }, (_, index) => ({
      profile: { fid: String(index + 1), username: `peer${index + 1}`, display_name: null },
      sent: 10,
      received: 5,
      mutual: 5,
    })),
  };
  const own = yearReviewShareText(data, "farcaster", "366713");
  assert.match(own, /^Here is my 2026 in review\.\n\nActive on 92\.5% of days so far · 880 original posts · 10,975 likes received\./);
  assert.doesNotMatch(yearReviewShareText({ ...data, end: "2026-12-31" }, "x", "366713"), /so far/);
  assert.match(own, /My Magnificent Seven\n@peer1 @peer2 @peer3 @peer4 @peer5 @peer6 @peer7\n/);
  assert.doesNotMatch(own, /@peer8/);
  assert.doesNotMatch(yearReviewShareText(data, "farcaster", "9"), /@peer/);
  assert.doesNotMatch(yearReviewShareText(data, "farcaster", "9"), /Here is my/);
  assert.doesNotMatch(yearReviewShareText(data, "farcaster"), /@peer/);
  assert.deepEqual(yearReviewShareText(data, "x", "366713").match(/@\w+/g), ["@NikolaiLeb", "@viniapp_xyz"]);
  assert.doesNotMatch(yearReviewShareText(data, "x", "366713"), /Magnificent Seven/);
  assert.equal(yearReviewVisualSeed(data), yearReviewVisualSeed({ ...data }));
  assert.notEqual(yearReviewVisualSeed(data), yearReviewVisualSeed({ ...data, profile: { ...data.profile, fid: "37" } }));
  assert.notEqual(yearReviewVisualSeed(data), yearReviewVisualSeed({ ...data, activity: { ...data.activity, casts: 881 } }));
  const long = {
    ...data,
    mutual: data.mutual.map((row, index) => ({
      ...row,
      profile: { ...row.profile, username: `peer${index}${"a".repeat(55)}` },
    })),
  };
  assert.ok(new TextEncoder().encode(yearReviewShareText(long, "farcaster", "366713")).length <= 320);
});

test("Farcaster desktop can decode the recap percentage twice while X reads it once", () => {
  const text = "@example’s 2026 in review.\n\nActive on 92.5% of days so far · Top 0.02%";
  const link = "https://faralytics.vercel.app/year-in-review?user=366713&ts=1797039410348&share=example";
  const fc = new URL(review.yearReviewComposerUrl("farcaster", text, link));
  assert.match(fc.search, /92\.5%2525/);
  assert.equal(decodeURIComponent(fc.searchParams.get("text")!), text);
  assert.equal(fc.searchParams.get("embeds[]"), link);
  const x = new URL(review.yearReviewComposerUrl("x", text, link));
  assert.equal(x.searchParams.get("text"), text);
  assert.equal(x.searchParams.get("url"), link);
});

test("What I did opens the recap without moving the eight ClickHouse rating positions", () => {
  const data: review.YearReview = {
    profile: { fid: "37", username: null, display_name: null }, end: "2026-12-11",
    activity: { casts: 10, replies: 20, recasts: 30, likes: 40, activeDays: 2, longestStreak: 1 },
    received: { replies: 50, recasts: 60, likes: 70, people: 0 },
    follows: { followed: 5, unfollowed: 2, followedYou: 1, unfollowedYou: 0 },
    topPost: null, words: [], days: [], channels: null, mutual: [], coverage: "",
  };
  const slides = review.yearReviewSections(data);
  assert.deepEqual(slides.map(s => s.kind), ["outgoing", "activity", "responses", "connections", "channels", "words", "people"]);
  assert.deepEqual(slides.map(s => s.title), [
    "What I did", "My activity", "How people responded", "How I connected", "My Channels", "My words", "My Magnificent Seven",
  ]);
  for (const slide of slides) assert.equal(slide.title, review.sectionNames[slide.kind]);
  assert.equal(review.activeDayPercent({ ...data, end:"2026-01-02" }), "100%");
  assert.equal(review.activeDayPercent({ ...data, end:"2026-01-03" }), "66.7%");
  assert.equal(review.activeDayPercent({ ...data, end:"2026-12-31" }), "0.5%");
  const ranks=review.matchedReviewRatings(data, [
    {metric:1,score:99,rank:1},
    {metric:7,score:70,rank:23},
    {metric:13,score:0,rank:10},
  ], 72000);
  assert.deepEqual(Object.keys(ranks),["Likes received"]);
  assert.equal(review.reviewRankLabel(ranks["Likes received"]),"#23");
  assert.deepEqual(review.ratedReviewStats(data), [
    ["Original casts", 10], ["Replies sent", 20], ["Recasts sent", 30], ["Likes sent", 40],
    ["Replies received", 50], ["Recasts received", 60], ["Likes received", 70], ["Distinct people", 0],
  ]);
  assert.equal(review.bestReviewRating(data), undefined);
  assert.equal(review.bestReviewRating(data, {
    "Distinct people": { rank: 1, percentile: 99, topPercent: 0.01 },
    "Likes received": { rank: 100, percentile: 99, topPercent: 0.101 },
    "Original casts": { rank: 102, percentile: 99, topPercent: 0.103 },
  })?.label, "Likes received");
});

test("channel reads recover independently after database, directory and ranking outages", async () => {
  let parents = 0, directories = 0, ranks = 0;
  const url = "https://farcaster.xyz/~/channel/dev";
  const { readChannelsWithRanks } = moduleFrom("lib/year-review-data.ts", {
    "server-only": {},
    "next/cache": {
      unstable_cache(fn: (...args: unknown[]) => Promise<unknown>) {
        const entries = new Map();
        return async (...args: unknown[]) => {
          const key = JSON.stringify(args);
          if (!entries.has(key)) entries.set(key, await fn(...args));
          return entries.get(key);
        };
      },
    },
    "~~/lib/activity": activity, "~~/lib/avatar": {}, "~~/lib/review-charts": {},
    "~~/lib/profile-data": {}, "~~/lib/word-cloud-data": {}, "~~/lib/word-cloud": {},
    "~~/lib/year-review": review, "~~/lib/year-review-queries": sql,
    "~~/lib/year-review-channels": await import("../packages/nextjs/lib/year-review-channels.ts"),
    "~~/utils/reportServerError": { reportServerError() {} },
    "~~/lib/clickhouse": {
      async query(statement: string, { fid }: { fid: string }) {
        if (statement === sql.yearReviewChannelsSql) {
          if (++parents <= 2) throw new Error("Database timeout");
          return [{ parent_url: fid === "37" ? "" : url, casts: 4 }];
        }
        assert.equal(statement, sql.yearReviewChannelRanksSql);
        if (++ranks === 1) throw new Error("No rankings");
        return [{ channel: 1, score: 4, rank: 9 }];
      },
    },
    "~~/lib/year-review-directory": {
      async channelDirectory() {
        if (++directories === 1) throw new Error("Directory offline");
        return new Map([[url, { id: "dev", imageUrl: null }]]);
      },
    },
  });
  const read = () => readChannelsWithRanks("366713", "2026-12-13");
  await assert.rejects(read(), /Database timeout/);
  assert.equal(parents, 2);
  await assert.rejects(read(), /Directory offline/);
  const partial = await read();
  assert.equal(partial.channels.posts, 4);
  assert.equal(partial.channelRanks.dev, undefined);
  assert.equal((await read()).channelRanks.dev, 9);
  assert.equal(parents, 3);
  const mainOnly = await readChannelsWithRanks("37", "2026-12-13");
  assert.equal(mainOnly.channels.count, 0);
  assert.equal(mainOnly.channels.main, 4);
  assert.equal(directories, 3);
  assert.equal(ranks, 2);
});

test("concurrent recaps share a directory and retain its last good index on refresh failure", async () => {
  let time = 0, calls = 0;
  const url = "https://farcaster.xyz/~/channel/dev";
  const { channelDirectory } = moduleFrom("lib/year-review-directory.ts", {
    "server-only": {}, "next/cache": { unstable_cache: (fn: unknown) => fn },
    "~~/lib/avatar-url": {}, "~~/utils/reportServerError": { reportServerError() {} },
  }, {}, {
    Date: { now: () => time }, AbortSignal,
    async fetch() {
      if (++calls !== 2) return new Response(null, { status: 503 });
      return Response.json({ result: { channels: [{ url, id: "dev" }] } });
    },
  });
  await assert.rejects(channelDirectory(), /unavailable/);
  const [first, second] = await Promise.all([channelDirectory(), channelDirectory()]);
  assert.equal(first.get(url).id, "dev");
  assert.equal(first, second);
  assert.equal(calls, 2);
  time += 900001;
  assert.equal(await channelDirectory(), first);
  assert.equal(await channelDirectory(), first);
  assert.equal(calls, 3);
});

test("channels resolve exact parent URLs, merge aliases and rank before limiting", async () => {
  const { summarizeChannels } = await import("../packages/nextjs/lib/year-review-channels.ts");
  const directory = new Map(["a","b","c","d","e","f"].map(id => [`https://farcaster.xyz/~/channel/${id}`, { id, imageUrl: null }]));
  directory.set("chain://legacy", { id: "a", imageUrl: null });
  const result = summarizeChannels([
    { parent_url: "", casts: "29" },
    { parent_url: "eip155:token", casts: "30" },
    { parent_url: "https://unlisted.example/a", casts: "21" },
    ...Array.from(directory.keys(), (parent_url, index) => ({ parent_url, casts: index + 1 })),
  ], directory);
  assert.deepEqual(result.top.map(row => [row.id, row.posts]), [["a",8],["f",6],["e",5],["d",4],["c",3]]);
  assert.deepEqual([result.main, result.unknown, result.posts, result.count, result.other], [29,51,28,6,2]);
  assert.deepEqual(summarizeChannels([], directory), { main: 0, unknown: 0, posts: 0, count: 0, other: 0, top: [] });
});


test("yearly ranks distinguish Top Casters positions, follow directions and exact ties", () => {
  const data = {
    activity: { casts: 10, replies: 20, recasts: 30, likes: 40 },
    received: { replies: 50, recasts: 60, likes: 70, people: 0 },
    follows: { followed: 5, unfollowed: 2, followedYou: 1, unfollowedYou: 3 },
    mentionsReceived: 17,
  } as review.YearReview;
  const rows = [30,17,5,2,1,3].map((score,i) => ({metric:i+8,score,rank:i+1}));
  const ratings = review.matchedReviewRatings(data,rows,100);
  assert.deepEqual(Object.keys(ratings), ["Casts and replies","Mentions received","People I followed","People I unfollowed","People who followed me","People who unfollowed me"]);
  assert.equal(ratings["People who followed me"].rank,5);
  assert.equal(ratings["People who unfollowed me"].topPercent,6);
  assert.deepEqual(review.matchedReviewRatings(data,rows,0),{});
  const frequencies = [{score:10,accounts:4},{score:5,accounts:2}];
  assert.deepEqual(review.frequencyRating(5,frequencies,100),{rank:5,percentile:9400/99,topPercent:6});
  assert.equal(review.frequencyRating(0,frequencies,100),undefined);
  assert.equal(review.frequencyRating(6,frequencies,100),undefined);
});

test("all-post response ranks and distinct follows use the correct yearly source and cutoff", () => {
  assert.match(sql.yearReviewReceivedSql,/FROM snapchain.received_actions FINAL/);
  assert.doesNotMatch(sql.yearReviewReceivedSql,/parent_hash|cast_hash/);
  assert.match(sql.yearReviewReceivedSql,/grouping\(month_num, utc_hour, weekday_num\)/);
  assert.match(sql.yearReviewReceivedSql,/GROUP BY GROUPING SETS \(\(\), \(month_num\), \(utc_hour\), \(weekday_num\)\)/);
  assert.match(sql.yearReviewReceivedSql,/uniqExact\(fid\) AS people/);
  assert.match(sql.yearReviewReceivedSql,/fid != recipient_fid/);
  assert.match(sql.yearReviewTopPostSql,/empty\(parent_hash\)/);
  assert.match(sql.yearReviewRatingsSql,/FROM farcaster.top_casters_daily/);
  assert.match(sql.yearReviewRatingsSql,/day BETWEEN \{start:Date\} AND \{end:Date\}/);
  assert.match(sql.yearReviewFollowRanksSql,/FROM farcaster.unique_follow_counts_yearly/);
  assert.match(sql.yearReviewFollowRanksSql,/through = \{end:Date\}/);
  for(const q of [sql.yearReviewRatingsSql,sql.yearReviewChannelRanksSql,sql.yearReviewFollowRanksSql])
    assert.match(q,/ORDER BY score DESC, fid ASC/);
});

test("stream returns the overview before the post, signals failure and isolates the global switch", async () => {
  const makeRoute = (fail: boolean, enabled: boolean) => {
    let finish!: () => void;
    const later = new Promise<void>(resolve => { finish = resolve; });
    const route = moduleFrom("app/api/year-in-review/route.ts", {
      "~~/lib/activity": activity,
      "~~/lib/data": { resolveAccount: async () => "5818" },
      "~~/lib/year-review": review,
      "~~/lib/year-review-share": { protectedYearReviewSharePath: () => undefined },
      "~~/lib/year-review-access": { yearReviewAccess: async () => "allowed" },
      "~~/lib/year-review-data": {
        readGlobalReviewPosts: async () => [{ interactions: 22 }],
        readYearReview: async (fid: string, end: string, emit: (event: unknown) => void) => {
          emit({ part: "overview", data: { profile: { fid }, end } });
          await later;
          if (fail) throw new Error("private database details");
          emit({ part: "post", data: { topPost: null } });
        },
      },
      "~~/utils/reportServerError": { withErrorReporting: (_: unknown, fn: unknown) => fn, reportServerError: () => {} },
    }, { CAST_ENGAGEMENT_DAILY: enabled ? "1" : "0" });
    return { route, finish };
  };
  for (const fail of [false, true]) {
    const { route, finish } = makeRoute(fail, !fail);
    const response = await route.GET({ nextUrl: new URL("https://example.com/api/year-in-review?fid=5818&stream=1") });
    assert.match(response.headers.get("Content-Type"), /ndjson/);
    const reader = response.body.getReader();
    const read = async () => JSON.parse(new TextDecoder().decode((await reader.read()).value));
    const first = await read();
    assert.equal(first.part, "overview");
    assert.equal(first.data.profile.fid, "5818");
    finish();
    if (fail) assert.deepEqual(await read(), { part: "error" });
    else {
      assert.equal((await read()).part, "post");
      assert.deepEqual(await read(), { part: "done" });
    }
    assert.equal((await reader.read()).done, true);
    const global = await route.GET({ nextUrl: new URL("https://example.com/api/year-in-review?global=1") });
    assert.equal(global.status, fail ? 404 : 200);
    if (!fail) assert.equal((await global.json()).posts[0].interactions, 22);
  }
});

test("chapter links round-trip every view and reject inapplicable filters, duplicates and future months", () => {
  const parse = (query: string) => selections.readSectionQuery(query, "2026-08-22");
  for (const chapter of selections.chapters) {
    const initial = selections.initialSection(chapter);
    assert.deepEqual(parse(selections.sectionQuery(initial)), initial);
  }
  for (const query of [
    "chapter=outgoing&metric=replies&view=hour&slot=0",
    "chapter=responses&metric=people&view=weekday&slot=7",
    "chapter=responses&view=mix",
    "chapter=activity&metric=unlikes&view=year",
    "chapter=activity&metric=casts&view=month&slot=1",
  ]) assert.equal(selections.sectionQuery(parse(query)!), query);
  for (const query of [
    "chapter=bad", "chapter=activity&metric=__proto__", "chapter=words&slot=2",
    "chapter=people&chapter=activity", "chapter=outgoing&view=mix", "chapter=responses&metric=casts",
    "chapter=activity&view=month&slot=9", "chapter=outgoing&view=weekday&slot=0",
    "chapter=outgoing&view=hour&slot=24", "chapter=responses&view=mix&slot=0",
  ]) assert.throws(() => parse(query), /valid recap/);
});
test("only the owner's Farcaster people share tags their mutuals", () => {
  const data = { profile: { fid:"37", username:"owner" }, mutual:[{profile:{username:"friend"}}] } as review.ReviewResult;
  const section = selections.initialSection("people");
  assert.match(selections.sectionText(data, section, "farcaster","37"), /@friend/);
  assert.doesNotMatch(selections.sectionText(data, section, "farcaster","3"), /@friend/);
  const x = selections.sectionText(data, section, "x","37");
  assert.doesNotMatch(x, /@friend/);
  assert.match(x, /@NikolaiLeb with @viniapp_xyz/);
});

test("chapter snapshots keep only the selected metric, month and UTC slot", () => {
  const end = "2026-06-02";
  const data = {
    end,
    activity: { likes: 27 },
    hours: Array.from({length: 24}, (_, hour) => ({ likes: hour === 0 ? 7 : hour === 12 ? 20 : 0 })),
    days: [{ day: "2026-05-31", actions: 50 }, { day: "2026-06-01", actions: 12 }],
    dailyByType: { likes: [20, 7] },
  } as review.ReviewResult;
  const snapshot = (query: string) => selections.sectionSnapshot(data, selections.readSectionQuery(query, end)!);
  const midnight = snapshot("chapter=outgoing&metric=likes&view=hour&slot=0");
  assert.equal(midnight.value, 7);
  assert.equal(midnight.caption, "00:00 UTC");
  assert.equal(midnight.total, 27);
  assert.equal(snapshot("chapter=outgoing&metric=likes&view=hour").value, 20);
  const june = snapshot("chapter=activity&metric=likes&view=month&slot=6");
  assert.deepEqual(june.days, [{ date: "2026-06-01", actions: 7 }, { date: "2026-06-02", actions: 0 }]);
  assert.equal("dailyByType" in june, false);
});

test("review connection lists page over the latest action per distinct peer in both directions", async () => {
  const connections = await import("../packages/nextjs/lib/review-connections.ts");
  const before = "1767225601:18446744073709551615";
  const params = new URLSearchParams({fid:"366713",end:"2026-01-01",before});
  for (const kind of connections.connectionKinds) {
    params.set("kind", kind);
    const input = connections.connectionSelection(params);
    assert.equal(input.before?.peer,"18446744073709551615");
    const query = sql.reviewConnectionSql(kind.endsWith("You"), true);
    assert.match(query, kind.endsWith("You") ? /received_actions FINAL PREWHERE recipient_fid/ : /action_messages_by_fid FINAL PREWHERE fid/);
    assert.match(query,/max\(timestamp\)/);
    assert.match(query,/GROUP BY peer_id[\s\S]*WHERE \(ts, peer_id\) </);
    assert.match(query,/ORDER BY ts DESC, peer_id DESC/);
    assert.match(query,/action_type = \{action:String\}/);
    assert.doesNotMatch(sql.reviewConnectionSql(false,false),/\{ts:/);
  }
  for (const [key, value] of [["kind","unrecognized"],["fid","0"],["before","1767225601:0"],["before","1767225601:18446744073709551616"],["before","1767312000:3"],["before","no"]]) {
    const invalid = new URLSearchParams(params);
    invalid.set(key,value);
    assert.throws(()=>connections.connectionSelection(invalid),activity.InputError);
  }
});
