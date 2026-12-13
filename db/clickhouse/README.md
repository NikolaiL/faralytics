# Mention totals

Each signed cast or reply contributes one mention per distinct tagged FID. FID zero and self-mentions are excluded. The latest version of a message determines its tags. Captured pruned messages count, and deleted or revoked messages and casts with an active CastRemove are excluded.

The insert-triggered view copies all cast and reply versions, including empty mention arrays. A replacement refresh publishes the UTC daily counts at 01:00 UTC. Monthly and yearly views sum those daily counts. Coverage is limited to captured Snapchain history.

Faralytics uses the compact message table for incoming mentions in Top Interactions and the Year in Review peer rankings. Install and backfill it before deploying those queries. They use individual events so they can rank peers, preserve the selected time window, and count a reply that also mentions its recipient once.

## Install on the ClickHouse writer

Run the migration with the existing writer or administrator connection using the sync host's schema maintenance procedure. The application connection has SELECT access to the resulting views.

1. Run [001_mention_messages.sql](001_mention_messages.sql) to install the capture table and view before backfilling.
2. Run [002_mention_messages_backfill.sql](002_mention_messages_backfill.sql) for each partition from 0 through 15, sequentially. Pass `--param_partition=N` to `clickhouse-client` for each run. Completed partitions can be rerun because the destination keeps the latest version by FID and hash.
3. Run [003_mention_totals.sql](003_mention_totals.sql) after the backfill succeeds. Start and wait for the initial snapshot, then check the refresh status.

```sql
SYSTEM REFRESH VIEW snapchain.mention_totals_refresh;
SYSTEM WAIT VIEW snapchain.mention_totals_refresh;

SELECT status, last_success_time, read_rows, written_rows
FROM system.view_refreshes
WHERE database = 'snapchain' AND view = 'mention_totals_refresh';

SELECT year, mentions_sent, mentions_received
FROM farcaster.mention_totals_yearly
WHERE fid = 366713
ORDER BY year;
```

The refresh rebuilds the captured mention history so late changes can correct old buckets. Measure the initial backfill and refresh on the writer before increasing the cadence.

## Verify locally

```sh
CLICKHOUSE_BIN=/path/to/clickhouse bash db/clickhouse/test-mentions.sh
```

The test creates an isolated ClickHouse database and runs the migration with historical rows, duplicate deliveries, new inserts, repeated tags, empty-array replacements, revocations, explicit cast removals and late arrivals.

## Year in Review ratings

Install [004_year_review_ratings.sql](004_year_review_ratings.sql) on the writer and run the refreshes in order:

```sql
SYSTEM REFRESH VIEW snapchain.year_review_activity_daily_refresh;
SYSTEM WAIT VIEW snapchain.year_review_activity_daily_refresh;
SYSTEM REFRESH VIEW snapchain.year_review_metric_scores_refresh;
SYSTEM WAIT VIEW snapchain.year_review_metric_scores_refresh;
SYSTEM REFRESH VIEW snapchain.year_review_metric_histogram_refresh;
SYSTEM WAIT VIEW snapchain.year_review_metric_histogram_refresh;
```

The daily activity snapshot refreshes at 02:00 UTC. The score snapshot and histogram refresh in that order. The cohort is distinct FIDs with at least one captured action in the review year through the cutoff. An active account can have zero for a specific metric. The app shows a rating when the snapshot covers the selected cutoff and its score matches the displayed count. The eight scores are stored in the order displayed in the first two recap chapters, four per chapter.

Run the isolated score and histogram fixture with `CLICKHOUSE_BIN=/path/to/clickhouse bash db/clickhouse/test-year-review-ratings.sh`.

## Top Casters

[005_top_casters.sql](005_top_casters.sql) adds the general `farcaster.top_casters_daily` summary needed for `/top-casters`. Earlier recap work created the **2026-only** `year_review_activity_daily` and eight yearly scores, plus daily/monthly/yearly mention totals. Those do not provide all nine metrics over arbitrary timeframes. The new summary leaves those jobs unchanged.

Each UTC day/FID has up to three non-overlapping metric rows (outgoing, incoming and mentions), summed by the reader: original casts, replies/recasts/likes given, distinct mentions given, and replies/recasts/likes/mentions received. Outgoing and received figures count distinct captured positive signed actions, even when later undone; unlike/unrecast events do not subtract. Received actions exclude self-actions, include responses to replies and older posts, and belong to the response day. This differs deliberately from Year in Review's responses-to-original-posts-in-the-year rule. Mentions reuse migration 003's corrected-message semantics (distinct valid tags per cast/reply, no zero/self tags, latest versions, prune retained, revoke and active cast removals excluded).

The hourly replacement chain starts at **:20 UTC**: `top_casters_outgoing_refresh` → `top_casters_incoming_refresh` → `top_casters_mentions_refresh` → `top_casters_daily_refresh`. Each source replaces its own staging table, then the final job atomically publishes their union. Outgoing chooses the UTC cutoff; incoming and mentions reuse it. Today is partial and future timestamps are excluded. Rebuilding history corrects late arrivals and mention changes without additive counters or insert-triggered pipelines.

Source jobs run sequentially with two threads, a 6 GiB memory limit, a 3 GiB aggregation spill threshold, one spill-merge thread and a 15-minute runtime limit. The publication job has a 2 GiB/three-minute bound. Separating jobs prevents another aggregation's retained memory from forcing thousands of tiny spill files; the combined historical query exceeded 12 GiB while merging 233,018 spills. `FINAL` can process partitions independently because every source's replacement key fixes its partition; see [ClickHouse's FINAL guidance](https://clickhouse.com/resources/engineering/clickhouse-optimize-table-final). Inspect initial refresh cost before changing cadence.

Install with the existing writer connection, then wait and verify:

```sql
SYSTEM REFRESH VIEW snapchain.top_casters_outgoing_refresh;
SYSTEM WAIT VIEW snapchain.top_casters_outgoing_refresh;
SYSTEM REFRESH VIEW snapchain.top_casters_incoming_refresh;
SYSTEM WAIT VIEW snapchain.top_casters_incoming_refresh;
SYSTEM REFRESH VIEW snapchain.top_casters_mentions_refresh;
SYSTEM WAIT VIEW snapchain.top_casters_mentions_refresh;
SYSTEM REFRESH VIEW snapchain.top_casters_daily_refresh;
SYSTEM WAIT VIEW snapchain.top_casters_daily_refresh;
SELECT view, status, last_success_time, exception, read_rows, written_rows
FROM system.view_refreshes
WHERE database = 'snapchain' AND startsWith(view, 'top_casters_');
SELECT count(), max(generated_at) FROM farcaster.top_casters_daily;
```

Maintenance uses the existing sync checkout at `/home/forge/snapchain/clickhouse-sync` on the writer host. Load its server configuration through `src/config.mjs` and use `src/clickhouse.mjs`; do not alter the app's read-only credentials or the sync service/cursors. The local key is `~/Sites/forge`; if SSH authentication fails, unlock it in the owner's Mac Terminal with `ssh-add -t 1h ~/Sites/forge`. Never print credentials or copy server configuration into the app.

Verify with `CLICKHOUSE_BIN=/path/to/clickhouse bash db/clickhouse/test-top-casters.sh`. The isolated fixture covers duplicates, positive-action semantics, self/future exclusions, UTC midnight, corrected tags, equal-score ordering, anonymous Top 10, personalized Top 10/Top 5 plus neighbors, bottom-of-list truncation and unranked accounts.

## Live View quote-recasts

The existing `snapchain.messages` table already retains `embeds_json`; quote embeds are stored as `{"castId":{"fid":1325,"hash":{"type":"Buffer","data":[...]}}}`. This follows Snapchain’s [CastAdd/Embed/CastId schema](https://github.com/farcasterxyz/snapchain/blob/main/proto/definitions/message.proto). `action_messages` supplies the cast/reply event, and Live View enriches its existing bounded message lookup with embed references. It then loads at most four quoted cast references per displayed event through the existing `(fid,type,hash)` key, checking `cast_removals` and future timestamps before showing quoted text. Extract the embedded FID with `JSONExtractRaw` so UInt64 identities are not rounded by JavaScript JSON parsing. No raw ingestion change is required for quote display. Incoming-user filtering uses the supplemental index below. Quote casts retain their cast/reply metric and filter identity; plain reaction recasts remain distinct.


## Live View recipient index

The existing `received_actions` covers replies, likes/recasts and their undo actions, plus follows/unfollows. Migration [006_live_cast_recipients.sql](006_live_cast_recipients.sql) adds a sparse recipient/time index for mentions and quoted-cast authors already present in `snapchain.messages`. It deduplicates positive recipient FIDs and preserves UInt64 quote references. Canonical message metadata is checked on read so removed/revoked or corrected mention/quote references do not become false incoming matches. Existing raw ingestion and hourly summaries remain unchanged.

Install 006 first using the writer, then run [007_live_cast_recipients_backfill.sql](007_live_cast_recipients_backfill.sql) sequentially with `--param_partition=0` through 15. Each partition uses two threads, a 6 GB memory bound and a ten-minute timeout, and excludes future timestamps. The replacing key plus distinct pointer reads make insert/backfill overlap and repeat runs safe. Initial production backfill completed all 16 source partitions at about 6–7 seconds each. The app’s SELECT-only connection needs read access to the new table; no writer credentials enter the app.

`CLICKHOUSE_BIN=/path/to/clickhouse bash db/clickhouse/test-live-cast-recipients.sh` verifies live inserts, backfill overlap/repetition, quote UInt64 precision, repeated tags, reply classification, future/revoked/non-cast exclusion and correction of canonical references in an isolated local database. The fixture was also executed with an isolated ClickHouse Local directory on the writer.

## Unique follow and unfollow counts

[008_unique_follow_counts.sql](008_unique_follow_counts.sql) creates a daily replacement materialized view and a read-only projection, `farcaster.unique_follow_counts_yearly`. The first supported year is 2026. Each UTC year has one row per FID involved in follow or unfollow events through the last completed UTC day. It stores four distinct counterpart counts. A repeat follow of the same person counts once in that year. A follow and unfollow of that person each count once. Summing daily unique counts would double-count across days.

The 00:01 UTC job groups by year, actor, target and action type before expanding the two directions. It reads `snapchain.action_messages FINAL` with a 4 GiB memory cap and a five-minute timeout. Replacement incorporates corrections and late arrivals. The view retains one cutoff per year. For an older review date the app reads the actor/recipient indexes directly. Top Casters and sync ingestion are unchanged.

Run `CLICKHOUSE_BIN=/path/to/clickhouse bash db/clickhouse/test-unique-follow-counts.sh` for the isolated fixture. Apply 008 with the writer connection, then initialize and check the view.

```sql
SYSTEM REFRESH VIEW snapchain.unique_follow_counts_yearly_refresh;
SYSTEM WAIT VIEW snapchain.unique_follow_counts_yearly_refresh;
SELECT status, last_success_time, next_refresh_time, written_rows
FROM system.view_refreshes
WHERE database='snapchain' AND view='unique_follow_counts_yearly_refresh';
SELECT year, through, count(), sum(followed) = sum(followed_you), sum(unfollowed) = sum(unfollowed_you)
FROM farcaster.unique_follow_counts_yearly GROUP BY year, through;
```

Installed December 12, 2026. First refresh covered December 11 and wrote 786,457 rows. Both balance checks passed.

## Daily cast engagement and global top posts (009)

[009_cast_engagement_daily.sql](009_cast_engagement_daily.sql) was installed on December 12, 2026. Production uses `CAST_ENGAGEMENT_DAILY=1`. Without the flag, the personal recap uses its canonical query. The global list only reads the daily view, so an empty lookup never launches a global scan of messages.

### What the rows mean

The 2026 edition covers original posts and engagement from January 1 through the last completed UTC day, capped on December 31. A row is keyed by author, original cast hash and action day. `post_day` is the publication date. `through` identifies the snapshot cutoff. No rows are needed for days with no events.

- Count each surviving direct reply once by its own hash. Two replies from one person count twice. Join a cast removal by the reply author's FID and the removed reply hash. Exclude deleted originals, self-actions and nested replies.
- For each actor, original and reaction kind, the latest event wins. Removal wins a same-second tie. A re-like counts once on its new date. Likes and recasts are independent. Pruned records remain eligible. The current canonical record may already be marked deleted, and unavailable history cannot be reconstructed.
- `interactions` sums surviving likes, replies and recasts. `unlikes`, `unrecasts` and `deleted_replies` count captured removal events by their own day. Subtracting these again would undercount. A missing removal message can leave the deletion date unknown.
- A daily replacement at 00:03 UTC repairs earlier days when later removals or out-of-order data arrive. This is a snapshot of what survives at the cutoff. Filtering rows to a prior month gives that month's still-surviving actions, not a historical snapshot as of that month. Older signed cutoffs use the canonical reader. The historical activity and Top Casters counters continue to count actions taken.

### Verified December 12, 2026

The first successful refresh on ClickHouse 25.8.33.6 took 80 seconds, peaked at 3.04 GiB and produced 4,717,810 rows (200 MiB) through December 11 UTC. There were 29,201,217 surviving interactions. The initial attempt hit the 6 GiB limit during aggregation. Keep the tuned 2.75 GiB spill threshold, single merge thread, smaller blocks and 16 initial join buckets in 009. Lower spill thresholds can produce many tiny runs and expensive merges. For an existing view, update the query using `ALTER TABLE ... MODIFY QUERY` before refreshing. The scheduled refresh avoids the hourly Top Casters refresh at minute 20.

The read-only app account cannot change query memory settings. Run the global query without inline settings. It took 2.97 seconds server-side and peaked at 540 MiB. All ten leading cast hashes and scores matched the canonical query by author. The personal winners and per-post score checksums matched for 366713, 5818, 37 and a no-activity control. Some captured timestamps predate their parent (40 daily rows in this snapshot). Keep the event date from the source and use the same UTC bounds as the canonical query.

### Writer rollout checklist

1. Use the existing Forge writer workflow above. Confirm grants and database/table definitions for `snapchain.messages`, `snapchain.cast_removals` and `snapchain.received_actions`. Verify disk headroom for the table, replacement and up to 20 GiB of spill. Check refresh schedules and ingestion lag. Run the isolated fixture on the writer's ClickHouse version.

   ```sh
   CLICKHOUSE_BIN=/path/to/clickhouse bash db/clickhouse/test-cast-engagement.sh
   ```

2. Apply migration 009 with writer credentials. The target starts empty. Use a single manual refresh for the first backfill. No dual inserts, source mutations, cursor changes or service restarts are needed. The query caps memory at 6 GiB and concurrency at three threads. Monitor ingestion and use `SYSTEM CANCEL VIEW snapchain.cast_engagement_daily_refresh` if needed.

   ```sql
   SYSTEM REFRESH VIEW snapchain.cast_engagement_daily_refresh;
   SYSTEM WAIT VIEW snapchain.cast_engagement_daily_refresh;
   SELECT status, last_success_time, read_rows, written_rows, exception
   FROM system.view_refreshes
   WHERE database='snapchain' AND view='cast_engagement_daily_refresh';
   SELECT min(through), max(through), min(day), max(day), count(), sum(interactions),
          sum(unlikes), sum(unrecasts), sum(deleted_replies)
   FROM farcaster.cast_engagement_daily;
   ```

3. Verify the app's existing reader can SELECT the public view. Compare personal leaders and totals against the canonical fallback for 5818, 366713, 37 and accounts with known undo events. Check year boundaries, ties, zero-result accounts, all ten global winners and query memory. Check table size and refresh duration before enabling. If global aggregation is too expensive, materialize the ten winners after the daily refresh. Measure before adding another index.
4. Set `CAST_ENGAGEMENT_DAILY=1` in the app's server environment only after a successful backfill. Run the local prebuilt deployment workflow in the repository instructions. Verify the public bare page and personalized HTML, streamed responses, both social image sizes and NFT preparation. Recheck the first scheduled refresh. To roll back, unset the flag and redeploy. The app can keep using its canonical per-user fallback. Stop the refresh with `SYSTEM STOP VIEW snapchain.cast_engagement_daily_refresh` if necessary.

The global query in `packages/nextjs/lib/year-review-queries.ts` groups by numeric author FID and cast hash across the selected UTC days, orders by surviving interactions, and resolves only the winning posts. The personal query uses the author-first sorting key. The fixture executes both application queries and the canonical fallback against the same data.
