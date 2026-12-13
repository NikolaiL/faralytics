import { InputError } from "~~/lib/activity";
import { liveSelection } from "~~/lib/live-view";
import { loadLiveFeed, loadLiveMetrics, loadLiveView } from "~~/lib/live-view-data";
import { reportServerError, withErrorReporting } from "~~/utils/reportServerError";
export const runtime = "nodejs";
export const maxDuration = 30;
export const GET = withErrorReporting("/api/live-view", async (request) => {
  try {
    const start = performance.now();
    const params = request.nextUrl.searchParams;
    const part = params.get("part");
    const selection = liveSelection(params);
    const result = await (part === "feed"
      ? loadLiveFeed(selection)
      : part === "metrics"
        ? loadLiveMetrics(selection)
        : loadLiveView(selection));
    return Response.json(result, {
      headers: {
        "Cache-Control": "no-store",
        "Server-Timing": `${part === "feed" ? "feed" : part === "metrics" ? "metrics" : "live"};dur=${Math.round(performance.now() - start)}`,
      },
    });
  } catch (error) {
    if (error instanceof InputError) return Response.json({ error: error.message }, { status: error.status });
    reportServerError(error, "/api/live-view");
    return Response.json({ error: "Could not load live activity. Please try again." }, { status: 502 });
  }
});
