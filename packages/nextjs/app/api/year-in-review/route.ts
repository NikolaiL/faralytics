import { InputError } from "~~/lib/activity";
import { resolveAccount } from "~~/lib/data";
import { yearReviewEnd, yearReviewPath, type ReviewUpdate } from "~~/lib/year-review";
import { unlockYearReview, yearReviewAccess } from "~~/lib/year-review-access";
import { readChannelsWithRanks, readGlobalReviewPosts, readYearReview } from "~~/lib/year-review-data";
import { protectedYearReviewSharePath } from "~~/lib/year-review-share";
import { reportServerError, withErrorReporting } from "~~/utils/reportServerError";

export const runtime = "nodejs";
export const maxDuration = 45;
export const POST = withErrorReporting("/api/year-in-review", async (request) => {
  const body = await request.text();
  if (body.length > 2048) return new Response("Request too large.", { status: 413 });
  const form = new URLSearchParams(body);
  const user = form.get("user")?.slice(0, 64);
  const path = user ? yearReviewPath(user) : "/year-in-review";
  const url = new URL(path, request.url);
  if (!(await unlockYearReview(form.get("password") ?? "", url.protocol === "https:"))) {
    url.searchParams.set("error", "password");
  }
  return new Response(null, {
    status: 303,
    headers: { Location: url.pathname + url.search, "Cache-Control": "no-store" },
  });
});

export const GET = withErrorReporting("/api/year-in-review", async (request) => {
  const access = await yearReviewAccess();
  if (access !== "allowed")
    return Response.json({ error: "Review unavailable." }, { status: access === "locked" ? 401 : 404 });
  try {
    const params = request.nextUrl.searchParams;
    const end = yearReviewEnd(undefined);
    if (params.get("global") === "1") {
      if (process.env.CAST_ENGAGEMENT_DAILY !== "1") return new Response(null, { status: 404 });
      return Response.json(
        { end, posts: await readGlobalReviewPosts(end) },
        { headers: { "Cache-Control": "private, no-store" } },
      );
    }
    const fid = await resolveAccount(params.get("user") || params.get("fid") || "");
    if (params.get("part") === "channels") {
      const cutoff = yearReviewEnd(params.get("end"));
      return Response.json(await readChannelsWithRanks(fid, cutoff), {
        headers: { "Cache-Control": "private, no-store" },
      });
    }
    if (params.get("stream") === "1") {
      const encoder = new TextEncoder();
      let cancelled = false;
      const body = new ReadableStream({
        async start(controller) {
          function send(message: ReviewUpdate | { part: "done" | "error" }) {
            if (!cancelled) controller.enqueue(encoder.encode(JSON.stringify(message) + "\n"));
          }
          try {
            await readYearReview(fid, end, (update) => {
              if (update.part === "overview") update.data.sharePath = protectedYearReviewSharePath(fid, end);
              send(update);
            });
            send({ part: "done" });
          } catch (error) {
            reportServerError(error, "/api/year-in-review");
            send({ part: "error" });
          } finally {
            if (!cancelled) controller.close();
            cancelled = true;
          }
        },
        cancel() {
          cancelled = true;
        },
      });
      return new Response(body, {
        headers: {
          "Content-Type": "application/x-ndjson; charset=utf-8",
          "Cache-Control": "private, no-store, no-transform",
          "X-Accel-Buffering": "no",
        },
      });
    }
    const data = await readYearReview(fid, end);
    return Response.json(
      { ...data, sharePath: protectedYearReviewSharePath(fid, end) },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    if (error instanceof InputError) return Response.json({ error: error.message }, { status: error.status });
    reportServerError(error, "/api/year-in-review");
    return Response.json({ error: "Could not load this review. Try again." }, { status: 502 });
  }
});
