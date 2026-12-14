import { readSectionQuery } from "~~/lib/review-selection";
import { chapterArtwork } from "~~/components/ChapterArtwork";
import { unstable_cache } from "next/cache";
import { ImageResponse } from "next/og";
import { GenericYearReviewOg, prepareYearReviewOg } from "~~/components/YearReviewOg";
import { InputError } from "~~/lib/activity";
import { resolveAccount } from "~~/lib/data";
import { OG_FONTS } from "~~/lib/og-fonts";
import { yearReviewEnd } from "~~/lib/year-review";
import { yearReviewAccess, yearReviewIsPublic } from "~~/lib/year-review-access";
import { readReviewChapter, readYearReview } from "~~/lib/year-review-data";
import { isProtectedYearReviewShare, protectedYearReviewShareEnd } from "~~/lib/year-review-share";
import { reportServerError, withErrorReporting } from "~~/utils/reportServerError";

export const runtime = "nodejs";
export const maxDuration = 60;
// Only complete, successful renders enter the data cache. All requests still
// pass the access and signature checks before this function can be reached.
const fullCard = unstable_cache(
  async (fid: string, end: string, height: 600 | 800) => {
    const artwork = await prepareYearReviewOg(await readYearReview(fid, end), height);
    const png = new ImageResponse(artwork, { width: 1200, height, fonts: OG_FONTS });
    return Buffer.from(await png.arrayBuffer()).toString("base64");
  },
  ["year-review-full-png-v1"],
  { revalidate: 300 },
);

export const GET = withErrorReporting<{ params: Promise<{ format: string }> }>(
  "/api/og/year-in-review/[format]",
  async (request, context) => {
    const { format } = await context.params;
    if (format !== "farcaster.png" && format !== "x.png") return new Response(null, { status: 404 });
    const access = await yearReviewAccess();
    const params = request.nextUrl.searchParams;
    const user = params.get("user") || params.get("fid") || "";
    const anchor = params.get("end") ?? protectedYearReviewShareEnd(params.get("share"));
    const shared = !!anchor && isProtectedYearReviewShare(user, anchor, params.get("ts"), params.get("share"));
    if (access !== "allowed" && !shared) return new Response(null, { status: access === "locked" ? 401 : 404 });
    try {
      const height = format === "x.png" ? 600 : 800;
      const cache = shared || yearReviewIsPublic() ? "public, max-age=300, s-maxage=300" : "private, no-store";
      let artwork = <GenericYearReviewOg height={height} />;
      if (user) {
        const end = yearReviewEnd(anchor);
        const fid = shared ? user : await resolveAccount(user);
        const selection = readSectionQuery(params.toString(), end);
        if (!selection) {
          const bytes = Buffer.from(await fullCard(fid, end, height), "base64");
          return new Response(bytes, { headers: { "Content-Type": "image/png", "Cache-Control": cache } });
        }
        artwork = await chapterArtwork(await readReviewChapter(fid, end, selection.chapter), selection, height);
      }
      return new ImageResponse(artwork, {
        width: 1200,
        height,
        fonts: OG_FONTS,
        headers: {
          "Cache-Control": cache,
        },
      });
    } catch (error) {
      if (error instanceof InputError) return Response.json({ error: error.message }, { status: error.status });
      reportServerError(error, "/api/og/year-in-review/[format]");
      return Response.json({ error: "Could not generate the recap image." }, { status: 502 });
    }
  },
);
