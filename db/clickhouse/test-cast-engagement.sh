#!/usr/bin/env bash
set -euo pipefail
sql_dir="$(cd "$(dirname "$0")" && pwd)"
scratch="$(mktemp -d)"
trap 'rm -rf "$scratch"' EXIT
{
cat <<'SQL'
CREATE DATABASE snapchain ENGINE=Atomic;
CREATE DATABASE farcaster ENGINE=Atomic;
CREATE TABLE snapchain.messages (
    fid UInt64, type UInt16, hash String, version UInt64, timestamp UInt32,
    operation LowCardinality(String), parent_fid UInt64, parent_hash String,
    target_fid UInt64, target_hash String, reaction_type UInt16
) ENGINE=ReplacingMergeTree(version) ORDER BY (fid,type,hash);
CREATE TABLE snapchain.cast_removals (
    fid UInt64, hash String, version UInt64, timestamp UInt32, operation String, target_hash String
) ENGINE=ReplacingMergeTree(version) ORDER BY (fid,hash);
-- Farcaster second 157766400 is 2026-01-01 00:00:00 UTC.
INSERT INTO snapchain.messages VALUES
(1,1,'p',1,157766400,'merge',0,'',0,'',0),
(12,1,'q',1,157766400,'merge',0,'',0,'',0),
(12,1,'gone',1,157766400,'merge',0,'',0,'',0),
(1,1,'old',1,157766399,'merge',0,'',0,'',0),
(2,3,'a',1,157766410,'merge',0,'',1,'p',1),
(2,3,'a',1,157766410,'merge',0,'',1,'p',1),
(2,4,'b',1,157852801,'merge',0,'',1,'p',1),
(2,3,'c',1,157939202,'merge',0,'',1,'p',1),
(2,3,'d',1,157766410,'merge',0,'',1,'p',2),
(2,4,'e',1,157852800,'merge',0,'',1,'p',2),
(3,1,'r1',1,157766411,'merge',1,'p',0,'',0),
(3,1,'r2',1,157766412,'merge',1,'p',0,'',0),
(3,1,'r3',1,157766413,'prune',1,'p',0,'',0),
(3,1,'r4',1,157766414,'merge',3,'r3',0,'',0),
(1,3,'self',1,157766466,'merge',0,'',1,'p',1),
(2,3,'other',1,157766412,'merge',0,'',12,'q',2),
(2,3,'removed-post',1,157766412,'merge',0,'',12,'gone',2),
(2,3,'old-post',1,157766412,'merge',0,'',1,'old',1),
(7,3,'dup',1,157766415,'merge',0,'',12,'q',1),
(7,4,'tie',1,157766415,'merge',0,'',12,'q',1),
(7,3,'revoked',1,157766422,'merge',0,'',12,'q',1),
(7,3,'revoked',2,157766422,'revoke',0,'',12,'q',1),
(8,3,'future',1,249307200,'merge',0,'',1,'p',1);
INSERT INTO snapchain.cast_removals VALUES
(3,'del',1,157852811,'merge','r1'),(12,'del2',1,157852812,'merge','gone');
SQL
cat "$sql_dir/009_cast_engagement_daily.sql"
# Run the application's exact SQL against the same isolated fixture.
check_readers() {
  node --experimental-strip-types --input-type=module - "$sql_dir" <<'JS'
const { yearReviewGlobalPostsSql, yearReviewTopPostSql, yearReviewDailyTopPostSql } =
  await import(process.argv[2]+"/../../packages/nextjs/lib/year-review-queries.ts");
for(const sql of [yearReviewGlobalPostsSql, yearReviewTopPostSql, yearReviewDailyTopPostSql]){
  const global=sql===yearReviewGlobalPostsSql;
  const q=sql.replaceAll("{start:Date}", "toDate('2026-01-01')")
    .replaceAll("{end:Date}", "least(toDate(now('UTC')) - 1,toDate('2026-12-31'))")
    .replaceAll("{fid:UInt64}", "toUInt64(1)");
  console.log("SELECT throwIf((SELECT groupArray((cast_hash,"+(global?"score":"interactions")+")) FROM ("+q+")) != "+(global?"[('p',3),('q',1)]":"[('p',3)]")+");");
}
JS
}
cat <<'SQL'
SYSTEM REFRESH VIEW snapchain.cast_engagement_daily_refresh;
SYSTEM WAIT VIEW snapchain.cast_engagement_daily_refresh;
CREATE VIEW snapchain.received_actions_view AS SELECT parent_fid AS recipient_fid, fid,
  concat('0x', hash) AS hash, 'reply' AS action_type FROM snapchain.messages FINAL WHERE type=1;
CREATE TABLE snapchain.received_actions ENGINE=ReplacingMergeTree ORDER BY (recipient_fid,fid,hash)
  AS SELECT * FROM snapchain.received_actions_view;
SQL
check_readers
cat <<'SQL'
SELECT throwIf((SELECT [sum(likes),sum(replies),sum(recasts),sum(unlikes),sum(deleted_replies),sum(unrecasts)]
  FROM farcaster.cast_engagement_daily WHERE author_fid=1) != [1,2,0,1,1,1]);
SELECT throwIf((SELECT sum(interactions) FROM farcaster.cast_engagement_daily WHERE day='2026-01-02') != 0);
SELECT throwIf((SELECT sum(interactions) FROM farcaster.cast_engagement_daily WHERE day='2026-01-03') != 1);
SELECT throwIf((SELECT sum(interactions) FROM farcaster.cast_engagement_daily WHERE author_fid=12) != 1);
SELECT throwIf((SELECT uniqExact(cast_hash) FROM farcaster.cast_engagement_daily) != 2);
INSERT INTO snapchain.cast_removals VALUES (3,'late',1,157939223,'merge','r2');
INSERT INTO snapchain.messages VALUES (2,4,'f',1,157939220,'merge',0,'',1,'p',1);
SYSTEM REFRESH VIEW snapchain.cast_engagement_daily_refresh;
SYSTEM WAIT VIEW snapchain.cast_engagement_daily_refresh;
SELECT throwIf((SELECT sum(interactions) FROM farcaster.cast_engagement_daily WHERE author_fid=1) != 1);
SELECT throwIf((SELECT sum(deleted_replies) FROM farcaster.cast_engagement_daily WHERE author_fid=1) != 2);
SQL
} | "${CLICKHOUSE_BIN:-clickhouse}" local --path "$scratch" --multiquery
