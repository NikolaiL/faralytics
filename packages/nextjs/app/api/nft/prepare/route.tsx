import { preparePeakOg } from "~~/components/PeakHoursOg";
import {
  peakSelection,
  peakTypes,
  peakSummary,
  peakActor,
  peakParams,
  peakPeriodLabel,
  weekdays,
  interval,
} from "~~/lib/peak-hours";
import { loadPeakHours } from "~~/lib/peak-hours-data";
import { prepareYearReviewSquare } from "~~/components/YearReviewSquare";
import { prepareTopCastersOg } from "~~/components/TopCastersOg";
import { casterMetrics, casterPath, casterPeriodLabel, casterSelection, casterTitle } from "~~/lib/top-casters";
import { loadTopCasters } from "~~/lib/top-casters-data";
import {
  hasReviewActivity,
  yearReviewEnd,
  yearReviewPath,
  yearReviewSections,
  yearReviewYear,
} from "~~/lib/year-review";
import { yearReviewAccess, yearReviewCanMint } from "~~/lib/year-review-access";
import { readSectionQuery, sectionHeading, sectionQuery, sectionSnapshot } from "~~/lib/review-selection";
import { chapterArtwork } from "~~/components/ChapterArtwork";
import { readReviewChapter, readYearReview } from "~~/lib/year-review-data";
import { wordCloudPath, wordCloudPeriods, wordCloudSelection } from "~~/lib/word-cloud";
import { prepareWordCloudArtwork } from "~~/lib/word-cloud-artwork";
import { resolveAccount } from "~~/lib/data";
import { interactionMetrics, interactionSelection } from "~~/lib/interaction-ranking";
import { prepareRankingArtwork } from "~~/lib/interaction-ranking-artwork";
import { FollowersOg } from "~~/components/FollowersOg";
import { TimelineOg } from "~~/components/TimelineOg";
import { loadFollowers } from "~~/lib/follower-data";
import { followersPath } from "~~/lib/followers";
import { loadTimeline } from "~~/lib/follow-timeline-data";
import { timelineSharePath } from "~~/lib/timeline-share";
import { OG_FONTS } from "~~/lib/og-fonts";
import { ImageResponse } from "next/og";
import sharp from "sharp";
import { FriendshipOg } from "~~/components/FriendshipOg";
import { loadFriendship } from "~~/lib/friendship-data";
import { ActivityOg } from "~~/components/ActivityOg";
import { loadActivity } from "~~/lib/data";
import { loadAvatar } from "~~/lib/avatar";
import { InputError, periodLabel, sharePath } from "~~/lib/activity";
import { signNFTPackage } from "~~/lib/nft-auth";
import { contentCID } from "~~/lib/ipfs";
import { reportServerError, withErrorReporting } from "~~/utils/reportServerError";
export const runtime = "nodejs";
export const maxDuration = 60;
export const POST = withErrorReporting("/api/nft/prepare", async (request) => {
  try {
    const text = await request.text();
    if (text.length > 2048) return Response.json({ error: "Request too large." }, { status: 413 });
    const input = JSON.parse(text);
    const isYearReview = input?.kind === "year-review";
    if (isYearReview) {
      const access = await yearReviewAccess();
      if (access !== "allowed") throw new InputError("Review unavailable.", access === "locked" ? 401 : 404);
    }
    const previewOnly = isYearReview && !yearReviewCanMint();
    if (!previewOnly && (!process.env.PINATA_JWT || !process.env.PINATA_API_SECRET))
      return Response.json({ error: "NFT storage is not configured." }, { status: 503 });
    const { artwork, metadata } = await prepareSnapshot(input);
    const response = new ImageResponse(artwork, { width: 1200, height: isYearReview ? 1200 : 800, fonts: OG_FONTS });
    const image = await sharp(Buffer.from(await response.arrayBuffer()))
      .png({ palette: true, colors: 256, effort: 6 })
      .toBuffer();
    if (image.length > 262_144) throw new Error("NFT image exceeds the immutable raw-block size limit.");
    if (previewOnly)
      return Response.json({ imageBase64: image.toString("base64") }, { headers: { "Cache-Control": "no-store" } });
    const imageURI = `ipfs://${await contentCID(image)}`;
    const metadataJSON = JSON.stringify({ ...metadata, image: imageURI });
    if (isYearReview && Buffer.byteLength(metadataJSON) > 64000)
      throw new Error("Review metadata exceeds the NFT package limit.");
    const metadataURI = `ipfs://${await contentCID(Buffer.from(metadataJSON))}`;
    return Response.json(
      {
        signature: signNFTPackage(metadataURI),
        imageURI,
        metadataURI,
        imageBase64: image.toString("base64"),
        metadataJSON,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    if (error instanceof InputError) return Response.json({ error: error.message }, { status: error.status });
    if (error instanceof SyntaxError) return Response.json({ error: "Invalid request." }, { status: 400 });
    reportServerError(error, "/api/nft/prepare");
    return Response.json({ error: "Could not prepare the NFT image. Please try again." }, { status: 502 });
  }
});

function prepareSnapshot(input: Record<string, unknown> | null) {
  switch (input?.kind) {
    case "peak-hours":
      return preparePeakHours(input);
    case "top-casters":
      return prepareTopCasters(input);
    case "year-review":
      return prepareYearReview(input);
    case "word-cloud":
      return prepareWordCloud(input);
    case "interactions":
      return prepareInteractions(input);
    case "friendship":
      return prepareFriendship(input);
    case "followers":
      return prepareFollowers(input);
    case "follow-timeline":
      return prepareTimeline(input);
    case undefined:
      return prepareActivity(input ?? {});
    default:
      throw new InputError("Choose a supported NFT snapshot.");
  }
}

async function prepareTopCasters(input: Record<string, unknown>) {
  if (
    typeof input.period !== "string" ||
    typeof input.end !== "string" ||
    typeof input.metric !== "string" ||
    (input.user !== undefined && typeof input.user !== "string")
  )
    throw new InputError("Choose a ranking category, timeframe and end date.");
  const params = new URLSearchParams({ period: input.period, end: input.end, metric: input.metric });
  if (typeof input.user === "string") params.set("user", input.user);
  const selection = casterSelection(params);
  if (selection.period !== input.period || selection.metric !== input.metric || selection.user !== input.user)
    throw new InputError("Choose valid ranking filters.");
  const metric = selection.metric!;
  const data = await loadTopCasters(selection);
  const list = data.lists.find((list) => list.metric === metric)!;
  const profiles = data.profiles.filter(
    (profile) => profile.fid === selection.user || list.rows.some((row) => row.fid === profile.fid),
  );
  const subject = profiles.find((profile) => profile.fid === selection.user);
  const label = selection.user ? ` · ${subject?.username ? "@" + subject.username : "FID " + selection.user}` : "";
  const capturedAt = new Date().toISOString();
  return {
    artwork: await prepareTopCastersOg(selection, 800, data),
    metadata: {
      name: `Faralytics · ${casterTitle(metric, selection.period)}${label}`,
      description:
        "Snapshot of captured Farcaster rankings. User-submitted artwork; not proof of account ownership or complete history.",
      external_url: `https://faralytics.vercel.app${casterPath(selection, String(Date.parse(capturedAt)))}`,
      attributes: [
        { trait_type: "Type", value: "Top Casters" },
        { trait_type: "Category", value: casterMetrics[metric] },
        { trait_type: "Period", value: casterPeriodLabel(selection.period) },
        { trait_type: "From", value: data.start },
        { trait_type: "Through", value: data.through },
        ...(selection.user
          ? [
              { trait_type: "FID", value: selection.user },
              { trait_type: "Rank", value: list.userPosition ?? "Unranked" },
            ]
          : []),
        { trait_type: "Summary refreshed", value: data.updatedAt },
        { trait_type: "Captured at", value: capturedAt },
      ],
      properties: { topCasters: { selection, ...data, lists: [list], profiles } },
    },
  };
}

async function prepareActivity(input: { user?: unknown; period?: unknown; end?: unknown }) {
  if (typeof input?.user !== "string" || typeof input.period !== "string" || typeof input.end !== "string")
    throw new InputError("Choose an account and period.");
  const data = await loadActivity(input.user, input.period, input.end);
  const avatar = await nftAvatar(data.profile.pfp_url);
  const capturedAt = new Date().toISOString();
  return {
    artwork: (
      <ActivityOg data={data} avatar={avatar} generatedAt={capturedAt.slice(0, 19).replace("T", " ")} height={800} />
    ),
    metadata: {
      name: `Faralytics · @${data.profile.username || data.profile.fid} · ${data.period === "365" ? "365 days" : data.period}`,
      description: `Snapshot of captured Farcaster activity in ${periodLabel(data.period)}. User-submitted artwork; not proof of account ownership or complete history.`,
      external_url: `https://faralytics.vercel.app${sharePath(data.profile.fid, data.period, data.anchor)}`,
      attributes: [
        { trait_type: "FID", value: data.profile.fid },
        { trait_type: "Period", value: data.period },
        { trait_type: "Actions", value: data.total },
        { trait_type: "Active days", value: data.activeDays },
        { trait_type: "Longest streak", value: data.longestStreak },
        { trait_type: "Captured at", value: capturedAt },
      ],
      properties: { activity: data },
    },
  };
}

async function nftAvatar(source?: string | null) {
  const bytes = await loadAvatar(source);
  return bytes ? `data:image/png;base64,${bytes.toString("base64")}` : null;
}

async function prepareFriendship(input: { first?: unknown; second?: unknown; ts?: unknown }) {
  if (
    typeof input.first !== "string" ||
    typeof input.second !== "string" ||
    (input.ts !== undefined && typeof input.ts !== "string")
  )
    throw new InputError("Choose two accounts.");
  const ts = input.ts || Date.now().toString();
  const data = await loadFriendship(new URLSearchParams({ first: input.first, second: input.second, ts }));
  const [first, second] = data.profiles;
  const avatars = await Promise.all(data.profiles.map((profile) => nftAvatar(profile.pfp_url)));
  const capturedAt = new Date(Number(ts)).toISOString();
  const params = new URLSearchParams({ first: first.fid, second: second.fid, ts });
  const total = (period: "all" | "days30" | "days7") =>
    (data.counts[first.fid]?.[period] ?? 0) + (data.counts[second.fid]?.[period] ?? 0);
  return {
    artwork: <FriendshipOg data={data} avatars={avatars} height={800} ts={Number(ts)} />,
    metadata: {
      name: `Faralytics Friendship · @${first.username || first.fid} & @${second.username || second.fid}`,
      description:
        "Snapshot of captured Farcaster interactions between two accounts. This artwork does not verify account ownership or complete history.",
      external_url: `https://faralytics.vercel.app/friendship?${params}`,
      attributes: [
        { trait_type: "Type", value: "Friendship" },
        { trait_type: "First FID", value: first.fid },
        { trait_type: "Second FID", value: second.fid },
        { trait_type: "All-time interactions", value: total("all") },
        { trait_type: "30-day interactions", value: total("days30") },
        { trait_type: "7-day interactions", value: total("days7") },
        { trait_type: "Captured at", value: capturedAt },
      ],
      properties: { friendship: { profiles: data.profiles, counts: data.counts, events: data.events.slice(0, 10) } },
    },
  };
}

async function prepareFollowers(input: { fids?: unknown; end?: unknown }) {
  if (typeof input.fids !== "string" || typeof input.end !== "string")
    throw new InputError("Choose follower accounts and an end date.");
  const data = await loadFollowers({ fids: input.fids, end: input.end });
  const capturedAt = new Date().toISOString();
  const avatars = await Promise.all(data.series.map(({ profile }) => nftAvatar(profile.pfp_url)));
  const accounts = data.series.map(({ profile, followers }) => ({
    fid: profile.fid,
    username: profile.username,
    followers,
  }));
  return {
    artwork: (
      <FollowersOg data={data} avatars={avatars} height={800} generatedAt={capturedAt.slice(0, 19).replace("T", " ")} />
    ),
    metadata: {
      name: "Faralytics · Followers",
      description: "Snapshot of captured Farcaster follower history for the selected accounts.",
      external_url: `https://faralytics.vercel.app${followersPath(data, String(Date.parse(capturedAt)))}`,
      attributes: [
        { trait_type: "Type", value: "Followers" },
        { trait_type: "Accounts", value: accounts.length },
        { trait_type: "Chart end", value: data.anchor },
        { trait_type: "Captured at", value: capturedAt },
      ],
      properties: { followers: { accounts, from: data.from, end: data.anchor } },
    },
  };
}

async function prepareTimeline(input: { actor?: unknown; target?: unknown }) {
  const { actor, target } = input;
  if ((actor !== undefined && typeof actor !== "string") || (target !== undefined && typeof target !== "string"))
    throw new InputError("Choose valid timeline filters.");
  const timeline = await loadTimeline({ actor, target });
  const events = timeline.events.slice(0, 10);
  const generatedAt = new Date().toISOString();
  const data = { filters: timeline.filters, events, generatedAt };
  const sources = Array.from({ length: 22 }, (_, index) =>
    index === 20
      ? data.filters.actor?.pfp_url
      : index === 21
        ? data.filters.target?.pfp_url
        : index < 10
          ? events[index]?.actor.pfp_url
          : events[index - 10]?.target.pfp_url,
  );
  const avatars = await Promise.all(sources.map(nftAvatar));
  return {
    artwork: <TimelineOg data={data} avatars={avatars} height={800} snapshot />,
    metadata: {
      name: "Faralytics · Follow Timeline",
      description: "Snapshot of the latest captured Farcaster follows and unfollows for the selected timeline.",
      external_url: `https://faralytics.vercel.app${timelineSharePath(
        {
          actor: data.filters.actor?.fid,
          target: data.filters.target?.fid,
        },
        String(Date.parse(generatedAt)),
      )}`,
      attributes: [
        { trait_type: "Type", value: "Follow Timeline" },
        { trait_type: "Events", value: events.length },
        { trait_type: "Captured at", value: generatedAt },
      ],
      properties: { timeline: data },
    },
  };
}

async function prepareInteractions(input: { user?: unknown; period?: unknown; metric?: unknown }) {
  const { period, metric } = interactionSelection(input.period, input.metric);
  if (typeof input.user !== "string" || period !== input.period || metric !== input.metric)
    throw new InputError("Choose an account, period, and ranking mode.");
  const fid = await resolveAccount(input.user);
  const { artwork, profile, rows, label } = await prepareRankingArtwork(fid, period, metric, 800);
  const capturedAt = new Date().toISOString();
  const params = new URLSearchParams({ user: fid, period, metric, ts: String(Date.parse(capturedAt)) });
  return {
    artwork,
    metadata: {
      name: `Faralytics Top Interactions · ${profile.username ? "@" + profile.username : "FID " + fid}`,
      description: `Top captured Farcaster interactions ranked by ${interactionMetrics[metric].toLowerCase()} · ${label}.`,
      external_url: `https://faralytics.vercel.app/interactions?${params}`,
      attributes: [
        { trait_type: "Type", value: "Top Interactions" },
        { trait_type: "FID", value: fid },
        { trait_type: "Period", value: label },
        { trait_type: "Ranked by", value: interactionMetrics[metric] },
        { trait_type: "Captured at", value: capturedAt },
      ],
      properties: { interactions: { profile, period, metric, rows } },
    },
  };
}

async function prepareWordCloud(input: { user?: unknown; period?: unknown; at?: unknown }) {
  if (typeof input.user !== "string") throw new InputError("Choose a word cloud account.");
  const selection = wordCloudSelection(input.period, input.at);
  if (selection.period !== input.period || selection.at !== input.at)
    throw new InputError("Choose a valid word cloud period and snapshot time.");
  const fid = await resolveAccount(input.user);
  const { artwork, data, label } = await prepareWordCloudArtwork(fid, selection);
  if (!data.words.length) throw new InputError("This word cloud has no words to mint.");
  return {
    artwork,
    metadata: {
      name: `Faralytics · Word Cloud · ${label}`,
      description: `Most-used words in captured Farcaster casts and replies · ${wordCloudPeriods[selection.period]}.`,
      external_url: `https://faralytics.vercel.app${wordCloudPath(fid, selection)}`,
      attributes: [
        { trait_type: "FID", value: fid },
        { trait_type: "Period", value: wordCloudPeriods[selection.period] },
        { trait_type: "Captured casts with text", value: data.casts },
        { trait_type: "Snapshot through", value: new Date(Number(selection.at) * 1000).toISOString() },
      ],
      properties: { wordCloud: data },
    },
  };
}

async function prepareYearReview(input: { user?: unknown; end?: unknown; chapterQuery?: unknown }) {
  if (typeof input.user !== "string" || typeof input.end !== "string")
    throw new InputError("Choose a Farcaster account and a review date.");
  const end = yearReviewEnd(input.end);
  const fid = await resolveAccount(input.user);
  if (input.chapterQuery !== undefined) {
    if (typeof input.chapterQuery !== "string") throw new InputError("Invalid chapter.");
    const selection = readSectionQuery(input.chapterQuery, end);
    if (!selection) throw new InputError("Invalid chapter.");
    const data = await readReviewChapter(fid, end, selection.chapter);
    if (!hasReviewActivity(data) && !data.mutual.length && !data.channels?.posts)
      throw new InputError("No activity to mint.");
    const title = sectionHeading(selection);
    const name = data.profile.username ? "@" + data.profile.username : "FID " + fid;
    const params = sectionQuery(selection);
    return {
      artwork: await chapterArtwork(data, selection, 1200),
      metadata: {
        name: `Faralytics · ${yearReviewYear} · ${name} · ${title}`,
        description: `${name} · ${title}. Captured Farcaster activity in ${yearReviewYear}, UTC.`,
        external_url: "https://faralytics.vercel.app" + yearReviewPath(fid) + "&" + params,
        attributes: [
          { trait_type: "FID", value: fid },
          { trait_type: "Year", value: Number(yearReviewYear) },
          ...Array.from(new URLSearchParams(params), ([key, value]) => ({
            trait_type: key[0].toUpperCase() + key.slice(1),
            value,
          })),
        ],
        properties: { selection, yearReview: sectionSnapshot(data, selection) },
      },
    };
  }
  const data = await readYearReview(fid, end);
  const sections = yearReviewSections(data);
  if (!hasReviewActivity(data)) throw new InputError("This account has no captured activity in the selected year.");
  const label = data.profile.username ? `@${data.profile.username}` : `FID ${fid}`;
  return {
    artwork: await prepareYearReviewSquare(data),
    metadata: {
      name: `Faralytics · ${yearReviewYear} in Review · ${label}`,
      description: `Captured Farcaster activity in ${yearReviewYear}, including top posts, follows, words, and the Magnificent Seven.`,
      external_url: `https://faralytics.vercel.app${yearReviewPath(fid)}`,
      attributes: [
        { trait_type: "FID", value: fid },
        { trait_type: "Year", value: Number(yearReviewYear) },
        { trait_type: "Active days", value: data.activity.activeDays },
        { trait_type: "Longest streak", value: data.activity.longestStreak },
        ...(data.channels
          ? [
              { trait_type: "Channels", value: data.channels.count },
              { trait_type: "Original posts in channels", value: data.channels.posts },
            ]
          : []),
        ...sections
          .filter(({ kind }) => kind === "outgoing" || kind === "responses" || kind === "connections")
          .flatMap((section) => section.stats.map(([trait_type, value]) => ({ trait_type, value }))),
      ],
      properties: { yearReview: data },
    },
  };
}

async function preparePeakHours(input: Record<string, unknown>) {
  if (
    typeof input.type !== "string" ||
    typeof input.end !== "string" ||
    typeof input.period !== "string" ||
    (input.user !== undefined && (typeof input.user !== "string" || !input.user.trim()))
  )
    throw new InputError("Choose valid Peak Hours filters.");
  const params = new URLSearchParams({ type: input.type, end: input.end, period: input.period });
  if (typeof input.user === "string") params.set("user", input.user);
  const selection = peakSelection(params);
  const data = await loadPeakHours(selection);
  if (data.profile) selection.user = data.profile.fid;
  const { best, slots, total } = peakSummary(data.counts, selection.type);
  if (best === null) throw new InputError("Choose a period with activity.");
  const actor = peakActor(data.profile);
  const period = peakPeriodLabel(selection.period);
  return {
    artwork: await preparePeakOg(data, selection, 800),
    metadata: {
      name: `Faralytics · Peak Hours · ${actor} · ${period}`,
      description:
        "Captured Farcaster activity by weekday and hour in UTC. History may be incomplete. This snapshot does not verify account ownership.",
      external_url: "https://faralytics.vercel.app/peak-hours?" + peakParams(selection),
      attributes: [
        { trait_type: "Type", value: "Peak Hours" },
        { trait_type: "Actor", value: actor },
        ...(selection.user ? [{ trait_type: "FID", value: selection.user }] : []),
        { trait_type: "Period", value: period },
        { trait_type: "From", value: data.start },
        { trait_type: "Through", value: data.end },
        { trait_type: "Action", value: peakTypes[selection.type] },
        { trait_type: "Total", value: total },
        { trait_type: "Peak slot", value: weekdays[Math.floor(best / 24)] + " " + interval(best % 24) + " UTC" },
        { trait_type: "Peak count", value: slots[best] },
        { trait_type: "Captured at", value: new Date().toISOString() },
      ],
      properties: { peakHours: { selection, start: data.start, timezone: "UTC", weekdays, slots } },
    },
  };
}
