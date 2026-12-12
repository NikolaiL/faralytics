#!/usr/bin/env bash
set -euo pipefail
sql_dir="$(cd "$(dirname "$0")" && pwd)"
scratch="$(mktemp -d)"
trap 'rm -rf "$scratch"' EXIT
{
cat <<'SQL'
CREATE DATABASE snapchain ENGINE=Atomic;
CREATE DATABASE farcaster ENGINE=Atomic;
CREATE TABLE snapchain.action_messages (
  fid UInt64, target_fid Nullable(UInt64), timestamp DateTime64(0,'UTC'), hash String, action_type LowCardinality(String)
) ENGINE=ReplacingMergeTree ORDER BY (timestamp,hash,fid,action_type);
INSERT INTO snapchain.action_messages VALUES
(1,2,'2026-01-01 00:00:00','a','follow'),(1,2,'2026-01-01 00:00:00','a','follow'),
(1,2,'2026-01-02 00:00:00','b','unfollow'),(1,2,'2026-02-03 12:00:00','c','follow'),
(1,2,'2026-02-04 05:00:00','d','unfollow'),(1,3,'2026-02-06 00:00:00','e','follow'),
(3,1,'2026-02-07 12:00:00','f','follow'),(1,4,'2025-12-31 23:59:59','g','follow'),
(1,NULL,'2026-02-07 12:00:00','h','follow'),(0,1,'2026-02-07 12:00:00','i','follow'),
(1,4,'2026-02-09 12:00:00','j','like'),(1,4,'2099-01-01 00:00:00','k','follow');
SQL
cat "$sql_dir/008_unique_follow_counts.sql"
cat <<'SQL'
SYSTEM REFRESH VIEW snapchain.unique_follow_counts_yearly_refresh;
SYSTEM WAIT VIEW snapchain.unique_follow_counts_yearly_refresh;
SELECT throwIf((SELECT count() FROM farcaster.unique_follow_counts_yearly) != 3);
SELECT throwIf((SELECT [followed,unfollowed,followed_you,unfollowed_you] FROM farcaster.unique_follow_counts_yearly WHERE fid=1) != [2,1,1,0]);
SELECT throwIf((SELECT [followed,unfollowed,followed_you,unfollowed_you] FROM farcaster.unique_follow_counts_yearly WHERE fid=2) != [0,0,1,1]);
INSERT INTO snapchain.action_messages VALUES (3,2,'2026-01-05 00:00:00','late','follow');
SYSTEM REFRESH VIEW snapchain.unique_follow_counts_yearly_refresh;
SYSTEM WAIT VIEW snapchain.unique_follow_counts_yearly_refresh;
SELECT throwIf((SELECT [followed_you,unfollowed_you] FROM farcaster.unique_follow_counts_yearly WHERE fid=2) != [2,1]);
SQL
} | "${CLICKHOUSE_BIN:-clickhouse}" local --path "$scratch" --multiquery
