import { ImageResponse } from "next/og";
import { preparePeakOg } from "~~/components/PeakHoursOg";
import { InputError } from "~~/lib/activity";
import { OG_FONTS } from "~~/lib/og-fonts";
import { peakSelection } from "~~/lib/peak-hours";
import { loadPeakHours } from "~~/lib/peak-hours-data";
import { reportServerError, withErrorReporting } from "~~/utils/reportServerError";
export const runtime = "nodejs";
export const maxDuration = 60;
export const GET = withErrorReporting<{ params: Promise<{ format: string }> }>(
  "/api/og/peak-hours/[format]",
  async (request, context) => {
    const { format } = await context.params;
    if (format !== "farcaster.png" && format !== "x.png")
      return new Response("Image format not found", { status: 404 });
    try {
      const selection = peakSelection(request.nextUrl.searchParams);
      const data = await loadPeakHours(selection);
      const height = format === "x.png" ? 600 : 800;
      return new ImageResponse(await preparePeakOg(data, selection, height), {
        width: 1200,
        height,
        fonts: OG_FONTS,
        headers: { "Cache-Control": "public, max-age=300, s-maxage=3600" },
      });
    } catch (error) {
      if (error instanceof InputError) return Response.json({ error: error.message }, { status: error.status });
      reportServerError(error, "/api/og/peak-hours/[format]");
      return Response.json({ error: "Could not generate the Peak Hours image." }, { status: 502 });
    }
  },
);
