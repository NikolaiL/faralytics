-- Each actor/target pair contributes at most once per action type and UTC year.
-- Rebuild from FINAL so corrections and late arrivals are reflected on refresh.
CREATE TABLE IF NOT EXISTS snapchain.unique_follow_counts_yearly
(
    year UInt16,
    through Date,
    fid UInt64,
    followed UInt64,
    unfollowed UInt64,
    followed_you UInt64,
    unfollowed_you UInt64,
    generated_at DateTime64(3, 'UTC')
)
ENGINE = MergeTree ORDER BY (year, fid);

CREATE MATERIALIZED VIEW IF NOT EXISTS snapchain.unique_follow_counts_yearly_refresh
REFRESH EVERY 1 DAY OFFSET 1 MINUTE
TO snapchain.unique_follow_counts_yearly EMPTY AS
WITH toDate(now('UTC')) AS boundary
SELECT
    yr AS year,
    least(toDate(concat(toString(yr), '-12-31')), boundary - 1) AS through,
    account AS fid,
    countIf(incoming = 0 AND kind = 'follow') AS followed,
    countIf(incoming = 0 AND kind = 'unfollow') AS unfollowed,
    countIf(incoming = 1 AND kind = 'follow') AS followed_you,
    countIf(incoming = 1 AND kind = 'unfollow') AS unfollowed_you,
    now64(3, 'UTC') AS generated_at
FROM (
    SELECT yr, kind, side.1 AS account, side.2 AS incoming
    FROM (
        SELECT toYear(timestamp, 'UTC') AS yr, action_type AS kind, fid AS actor, assumeNotNull(target_fid) AS target
        FROM snapchain.action_messages FINAL
        WHERE timestamp >= toDateTime('2026-01-01', 'UTC') AND timestamp < toDateTime(boundary, 'UTC')
          AND action_type IN ('follow','unfollow') AND fid > 0 AND target_fid > 0
        GROUP BY yr, kind, actor, target
    )
    ARRAY JOIN [(actor, 0), (target, 1)] AS side
)
GROUP BY yr, account
SETTINGS max_threads = 3, max_final_threads = 1, max_memory_usage = 4294967296,
    max_bytes_before_external_group_by = 1610612736, max_temporary_data_on_disk_size_for_query = 10737418240,
    max_execution_time = 300;

CREATE VIEW IF NOT EXISTS farcaster.unique_follow_counts_yearly AS
SELECT * FROM snapchain.unique_follow_counts_yearly;
