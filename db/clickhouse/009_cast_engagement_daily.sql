-- Replacement refresh: an undo on Tuesday can change Monday's surviving totals.
-- Counts by action day, for original posts published during the 2026 edition.
CREATE TABLE IF NOT EXISTS snapchain.cast_engagement_daily
(
    through Date,
    author_fid UInt64,
    cast_hash String,
    post_day Date,
    day Date,
    likes UInt64,
    replies UInt64,
    recasts UInt64,
    unlikes UInt64,
    deleted_replies UInt64,
    unrecasts UInt64
)
ENGINE = MergeTree
PARTITION BY toYYYYMM(day)
ORDER BY (author_fid, post_day, cast_hash, day);

CREATE MATERIALIZED VIEW IF NOT EXISTS snapchain.cast_engagement_daily_refresh
REFRESH EVERY 1 DAY OFFSET 3 MINUTE
TO snapchain.cast_engagement_daily EMPTY AS
WITH
    least(toDate(now('UTC')), toDate('2027-01-01')) AS boundary,
    toUnixTimestamp(toDateTime('2026-01-01 00:00:00', 'UTC')) - 1609459200 AS since,
    toUnixTimestamp(toDateTime(boundary, 'UTC')) - 1609459200 AS until,
    removals AS (
        SELECT fid AS actor, target_hash AS removed_hash, min(timestamp) AS removed_at
        FROM snapchain.cast_removals FINAL
        WHERE timestamp >= since AND timestamp < until AND operation IN ('merge','prune')
        GROUP BY actor, removed_hash
    ),
    originals AS (
        SELECT fid AS author, hash AS post, timestamp AS posted_at
        FROM snapchain.messages FINAL
        PREWHERE type = 1 AND timestamp >= since AND timestamp < until
        WHERE fid > 0 AND empty(parent_hash) AND operation IN ('merge','prune')
          AND (fid, hash) NOT IN (SELECT actor, removed_hash FROM removals)
    ),
    -- One final reaction per actor, target and kind. Remove wins same-second conflicts.
    -- Count removal events separately, never subtract them from the surviving totals.
    reactions AS (
        SELECT target_fid AS author, target_hash AS post, fid AS actor, reaction_type AS kind,
               argMax(tuple(type,timestamp,operation), (timestamp,type,hash)) AS latest,
               groupArrayIf(timestamp, type = 4 AND operation IN ('merge','prune','delete')) AS undos
        FROM snapchain.messages FINAL
        PREWHERE type IN (3,4) AND timestamp >= since AND timestamp < until
        WHERE fid > 0 AND target_fid > 0 AND target_fid != fid AND notEmpty(target_hash)
          AND reaction_type IN (1,2) AND operation IN ('merge','prune','delete')
        GROUP BY author, post, actor, kind
    ),
    events AS (
        SELECT author, post, entry.1 AS at_second, entry.2 AS metric
        FROM reactions
        ARRAY JOIN arrayConcat(
            if(latest.1 = 3 AND latest.3 IN ('merge','prune'), [(latest.2, kind)], []),
            arrayMap(ts -> (ts, kind + 3), undos)
        ) AS entry
        UNION ALL
        -- A deletion refers to the reply hash, not to its parent post.
        SELECT r.parent_fid AS author, r.parent_hash AS post,
               if(d.removed_at > 0, d.removed_at, r.timestamp) AS at_second,
               if(d.removed_at > 0, 6, 3) AS metric
        FROM (
            SELECT fid, hash, timestamp, parent_fid, parent_hash, operation
            FROM snapchain.messages FINAL
            PREWHERE type = 1 AND timestamp >= since AND timestamp < until
            WHERE fid > 0 AND parent_fid > 0 AND parent_fid != fid AND notEmpty(parent_hash)
              AND operation IN ('merge','prune','delete')
        ) AS r
        LEFT JOIN removals AS d ON r.fid = d.actor AND r.hash = d.removed_hash
        WHERE d.removed_at > 0 OR r.operation IN ('merge','prune')
    )
SELECT boundary - 1 AS through, e.author AS author_fid, e.post AS cast_hash,
       toDate(toDateTime(o.posted_at + 1609459200,'UTC')) AS post_day,
       toDate(toDateTime(e.at_second + 1609459200,'UTC')) AS day,
       countIf(e.metric = 1) AS likes, countIf(e.metric = 3) AS replies,
       countIf(e.metric = 2) AS recasts, countIf(e.metric = 4) AS unlikes,
       countIf(e.metric = 6) AS deleted_replies, countIf(e.metric = 5) AS unrecasts
FROM events AS e
INNER JOIN originals AS o ON e.author = o.author AND e.post = o.post
GROUP BY e.author, e.post, post_day, day
SETTINGS optimize_move_to_prewhere_if_final = 0, max_threads = 3, max_final_threads = 1, max_block_size = 16384,
    join_algorithm = 'grace_hash', grace_hash_join_initial_buckets = 16, max_bytes_in_join = 536870912, max_memory_usage = 6442450944,
    aggregation_memory_efficient_merge_threads = 1, max_bytes_before_external_group_by = 2952790016, max_temporary_data_on_disk_size_for_query = 21474836480,
    max_execution_time = 1200;

CREATE VIEW IF NOT EXISTS farcaster.cast_engagement_daily AS
SELECT *, likes + replies + recasts AS interactions FROM snapchain.cast_engagement_daily;
