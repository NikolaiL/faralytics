import { unstable_cache } from "next/cache";
import { InputError, type Profile } from "~~/lib/activity";
import { query } from "~~/lib/clickhouse";
import { loadProfiles } from "~~/lib/profile-data";
import { connectionSelection, connectionPageSize, type ConnectionPage } from "~~/lib/review-connections";
import { yearReviewStart } from "~~/lib/year-review";
import { yearReviewAccess } from "~~/lib/year-review-access";
import { reviewConnectionSql } from "~~/lib/year-review-queries";
import { reportServerError, withErrorReporting } from "~~/utils/reportServerError";

export const runtime = "nodejs";
const path = "/api/year-in-review/connections";
const readPage = unstable_cache(
  async ({ fid, kind, end, before }: ReturnType<typeof connectionSelection>): Promise<ConnectionPage> => {
    const rows = await query<{ peer: string; ts: number }>(
      reviewConnectionSql(kind.endsWith("You"), !!before),
      {
        fid,
        start: yearReviewStart,
        end,
        action: kind.startsWith("un") ? "unfollow" : "follow",
        limit: String(connectionPageSize + 1),
        ...before,
      },
      { timeoutMs: 15000 },
    );
    const page = rows.slice(0, connectionPageSize);
    const profiles = await loadProfiles(
      page.map((row) => row.peer),
      4000,
    ).catch((error): Profile[] => {
      reportServerError(error, path);
      return [];
    });
    const byFid = new Map(profiles.map((profile) => [profile.fid, profile]));
    const last = page.at(-1);
    return {
      people: page.map(({ peer, ts }) => ({
        profile: byFid.get(peer) ?? { fid: peer, username: null, display_name: null },
        timestamp: new Date(Number(ts) * 1000).toISOString(),
      })),
      next: rows.length > page.length && last ? `${last.ts}:${last.peer}` : null,
    };
  },
  ["review-connections-v1"],
  { revalidate: 300 },
);

export const GET = withErrorReporting(path, async (request) => {
  const access = await yearReviewAccess();
  if (access !== "allowed")
    return Response.json({ error: "Review unavailable." }, { status: access === "locked" ? 401 : 404 });
  try {
    const selection = connectionSelection(request.nextUrl.searchParams);
    return Response.json(await readPage(selection), { headers: { "Cache-Control": "private, max-age=60" } });
  } catch (error) {
    if (error instanceof InputError) return Response.json({ error: error.message }, { status: error.status });
    reportServerError(error, path);
    return Response.json({ error: "Could not load connections." }, { status: 502 });
  }
});
