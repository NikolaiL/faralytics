// Run from the repository root with the same read-only environment as the app.
// node --env-file=packages/nextjs/.env.local --experimental-strip-types scripts/peak-hours-history.mjs
import { writeFile } from "node:fs/promises";
import { query } from "../packages/nextjs/lib/clickhouse.ts";
import { peakCounts, peakEvents } from "../packages/nextjs/lib/peak-hours.ts";

const years = {};
for (let year = 2021; year < new Date().getUTCFullYear(); year++) {
  const rows = [];
  // Bound each scan so even the highest-volume years fit the reader timeout.
  for (let month = 1; month <= 12; month += 3) {
    const start = year + "-" + String(month).padStart(2, "0") + "-01";
    rows.push(
      ...(await query(
        `SELECT toDayOfWeek(timestamp, 0, 'UTC') AS dow, toHour(timestamp, 'UTC') AS h, action_type, count() AS n
       FROM snapchain.action_messages FINAL
       WHERE timestamp >= toDateTime({start:Date}, 'UTC') AND timestamp < toDateTime({start:Date}, 'UTC') + INTERVAL 3 MONTH
         AND fid > 0 AND action_type IN {actions:Array(String)}
       GROUP BY dow, h, action_type`,
        {
          start,
          actions: JSON.stringify(Object.keys(peakEvents)).replaceAll('"', "'"),
        },
      )),
    );
  }
  years[year] = peakCounts(rows);
  console.log(
    year,
    rows.reduce((sum, row) => sum + Number(row.n), 0),
  );
}
await writeFile(
  "packages/nextjs/assets/peak-hours-history.json",
  JSON.stringify({ asOf: new Date().toISOString(), years }, null, 0) + "\n",
);
