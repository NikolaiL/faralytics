import { InputError } from "~~/lib/activity";
import { peakSelection } from "~~/lib/peak-hours";
import { loadPeakHours, loadPostingSlots } from "~~/lib/peak-hours-data";
import { reportServerError, withErrorReporting } from "~~/utils/reportServerError";
export const runtime = "nodejs";
export const maxDuration = 60;

export const GET = withErrorReporting("/api/peak-hours", async (request) => {
  try {
    const params = request.nextUrl.searchParams;
    const selection = peakSelection(params);
    if (params.get("view") === "responses") {
      if (!selection.user) throw new InputError("Choose an account to compare its posts.");
      return Response.json(await loadPostingSlots(selection), { headers: { "Cache-Control": "private, max-age=300" } });
    }
    return Response.json(await loadPeakHours(selection));
  } catch (error) {
    if (error instanceof InputError) return Response.json({ error: error.message }, { status: error.status });
    reportServerError(error, "/api/peak-hours");
    return Response.json({ error: "Could not load peak hours. Please try again." }, { status: 502 });
  }
});
