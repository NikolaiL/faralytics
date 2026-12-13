import { InputError } from "~~/lib/activity";
import { peakSelection } from "~~/lib/peak-hours";
import { loadPeakHours } from "~~/lib/peak-hours-data";
import { reportServerError, withErrorReporting } from "~~/utils/reportServerError";
export const runtime = "nodejs";
export const maxDuration = 60;

export const GET = withErrorReporting("/api/peak-hours", async (request) => {
  try {
    return Response.json(await loadPeakHours(peakSelection(request.nextUrl.searchParams)));
  } catch (error) {
    if (error instanceof InputError) return Response.json({ error: error.message }, { status: error.status });
    reportServerError(error, "/api/peak-hours");
    return Response.json({ error: "Could not load peak hours. Please try again." }, { status: 502 });
  }
});
