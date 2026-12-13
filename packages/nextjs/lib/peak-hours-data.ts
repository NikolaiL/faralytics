import "server-only";
import history from "~~/assets/peak-hours-history.json";
import { unstable_cache } from "next/cache";
import { query } from "./clickhouse";
import { datasetStatus, profileByFid, resolveAccount } from "./data";
import { dateKey } from "./activity";
import {
  combinePeakCounts,
  peakEvents,
  peakCounts,
  peakRange,
  peakYears,
  type PostingSlot,
  type PeakData,
  type PeakSelection,
  type PeakRow,
} from "./peak-hours";

const actions = `[${Object.keys(peakEvents)
  .map((key) => `'${key}'`)
  .join(",")}]`;
const archived: Record<string, PeakData["counts"]> = history.years;
const readHours = unstable_cache(
  async (fid: string, start: string, end: string) => {
    const table = fid ? "action_messages_by_fid" : "action_messages";
    const actor = fid ? "PREWHERE fid = {fid:UInt64}" : "";
    const rows = await query<PeakRow>(
      `SELECT toDayOfWeek(timestamp, 0, 'UTC') AS dow, toHour(timestamp, 'UTC') AS h, action_type, count() AS n
     FROM snapchain.${table} FINAL ${actor}
     WHERE timestamp >= toDateTime({start:Date}, 'UTC') AND timestamp < toDateTime({end:Date}, 'UTC') + INTERVAL 1 DAY
       AND fid > 0 AND action_type IN {actions:Array(String)}
     GROUP BY dow, h, action_type`,
      {
        start,
        end,
        fid: fid || "0",
        actions,
      },
      { timeoutMs: 27000 },
    );
    return peakCounts(rows);
  },
  ["peak-hours-v1"],
  { revalidate: 3600 },
);

const activeYears = unstable_cache(
  async (fid: string, through: string) => {
    if (!fid) return peakYears(through);
    const rows = await query<{ year: number }>(
      `SELECT toYear(timestamp,'UTC') AS year FROM snapchain.action_messages_by_fid FINAL
    PREWHERE fid={fid:UInt64}
    WHERE timestamp>=toDateTime('2021-01-01','UTC') AND timestamp < toDateTime({through:Date},'UTC') + INTERVAL 1 DAY
    AND action_type IN {actions:Array(String)} GROUP BY year ORDER BY year DESC`,
      { fid, through, actions },
    );
    return rows.map((r) => String(r.year));
  },
  ["peak-years-v1"],
  { revalidate: 3600 },
);

async function rangeCounts(fid: string, start: string, end: string) {
  if (fid || start.slice(4) !== "-01-01") return readHours(fid, start, end);
  // Reuse completed global years. A partial year must respect the link's cutoff.
  const parts: PeakData["counts"][] = [];
  for (let year = Number(start.slice(0, 4)); year <= Number(end.slice(0, 4)); year++) {
    const through = year === Number(end.slice(0, 4)) ? end : year + "-12-31";
    parts.push(
      through === year + "-12-31" && archived[year] ? archived[year] : await readHours("", year + "-01-01", through),
    );
  }
  return combinePeakCounts(parts);
}

export async function loadPeakHours(selection: PeakSelection): Promise<PeakData> {
  const { start, end } = peakRange(selection.period, new Date(), selection.end);
  const fid = selection.user ? await resolveAccount(selection.user) : "";
  const [counts, profile, status, years] = await Promise.all([
    rangeCounts(fid, start, end),
    fid ? profileByFid(fid) : null,
    datasetStatus(),
    activeYears(fid, dateKey(new Date(Date.now() - 86400000))),
  ]);
  return {
    start,
    end,
    counts,
    profile,
    years,
    coverage: status.coverage,
    catchingUp: status.current_state_is_ready !== 1,
  };
}

// Keep each original cast in the denominator, including those with no responses.
// The final day is for observation only. The feed tables count captured actions.
const readPostingSlots = unstable_cache(
  async (fid: string, start: string, end: string) => {
    const rows = await query<{ dow: number; hour: number; posts: string; responses: string }>(
      `
WITH toDateTime({start:Date},'UTC') AS since, toDateTime({end:Date},'UTC')+INTERVAL 1 DAY AS until
SELECT toDayOfWeek(posted,0,'UTC') AS dow,toHour(posted,'UTC') AS hour,count() AS posts,sum(responses) AS responses
FROM
(
 SELECT p.post AS post,p.posted AS posted,countIf(r.stamp>=p.posted AND r.stamp<p.posted+INTERVAL 24 HOUR) AS responses
 FROM (SELECT hash AS post,timestamp AS posted FROM snapchain.action_messages_by_fid FINAL
 PREWHERE fid={fid:UInt64} WHERE action_type='cast' AND timestamp>=since AND timestamp<until-INTERVAL 24 HOUR) AS p
 LEFT JOIN (SELECT if(action_type='reply',parent_hash,target_hash) AS target,timestamp AS stamp FROM snapchain.action_messages_by_fid FINAL
 PREWHERE (fid,timestamp,hash) IN (SELECT fid,timestamp,hash FROM snapchain.received_actions FINAL PREWHERE recipient_fid={fid:UInt64} WHERE timestamp>=since AND timestamp<until AND action_type IN ('like','reply','recast') AND fid>0 AND fid!=recipient_fid)
 ) AS r ON p.post=r.target
 GROUP BY p.post,p.posted
)
GROUP BY dow,hour
`,
      { fid, start, end },
      { timeoutMs: 18000 },
    );
    return rows.map(
      ({ dow, hour, posts, responses }): PostingSlot => ({
        dow,
        hour,
        posts: Number(posts),
        responses: Number(responses),
      }),
    );
  },
  ["posting-slots-v1"],
  { revalidate: 3600 },
);
export async function loadPostingSlots(selection: PeakSelection) {
  const { start, end } = peakRange(selection.period, new Date(), selection.end);
  const fid = await resolveAccount(selection.user || "");
  return readPostingSlots(fid, start, end);
}
