import { interactionEventsSql } from "./interaction-ranking.ts";

const period =
  "timestamp >= toDateTime({start:Date}, 'UTC') AND timestamp < toDateTime({end:Date}, 'UTC') + INTERVAL 1 DAY";

export const yearReviewOutgoingSql = `
SELECT toDate(timestamp, 'UTC') AS day, count() AS actions,
  countIf(action_type = 'cast') AS casts, countIf(action_type = 'reply') AS replies,
  countIf(action_type = 'recast') AS recasts, countIf(action_type = 'like') AS likes
FROM snapchain.action_messages_by_fid FINAL PREWHERE fid = {fid:UInt64}
WHERE ${period}
GROUP BY day ORDER BY day`;

export const yearReviewChannelsSql = `
SELECT ifNull(parent_url, '') AS parent_url, count() AS casts
FROM snapchain.action_messages_by_fid FINAL PREWHERE fid = {fid:UInt64}
WHERE action_type = 'cast' AND ${period}
GROUP BY parent_url`;

export const yearReviewFollowsSql = `
SELECT 'out' AS direction, uniqExactIf(target_fid, action_type = 'follow') AS follows,
  uniqExactIf(target_fid, action_type = 'unfollow') AS unfollows
FROM snapchain.action_messages_by_fid FINAL PREWHERE fid = {fid:UInt64}
WHERE ${period} AND action_type IN ('follow', 'unfollow') AND target_fid > 0
UNION ALL
SELECT 'in' AS direction, uniqExactIf(fid, action_type = 'follow') AS follows,
  uniqExactIf(fid, action_type = 'unfollow') AS unfollows
FROM snapchain.received_actions FINAL PREWHERE recipient_fid = {fid:UInt64}
WHERE ${period} AND action_type IN ('follow', 'unfollow') AND fid > 0`;

// Every captured response in the period counts, including responses to replies and older posts.
export const yearReviewReceivedSql = `
SELECT countIf(action_type = 'reply') AS replies, countIf(action_type = 'like') AS likes,
  countIf(action_type = 'recast') AS recasts, uniqExact(fid) AS people
FROM snapchain.received_actions FINAL PREWHERE recipient_fid = {fid:UInt64}
WHERE ${period} AND action_type IN ('reply','like','recast') AND fid > 0 AND fid != recipient_fid`;

// The featured cast still has to be an original from the review year.
export const yearReviewTopPostSql = `
WITH {fid:UInt64} AS account, if(type = 1, parent_hash, target_hash) AS cast_hash
SELECT cast_hash, count() AS interactions
FROM snapchain.messages FINAL
PREWHERE (fid, type, hash) IN (
  SELECT fid, toUInt16(if(action_type = 'reply', 1, 3)), substring(hash, 3)
  FROM snapchain.received_actions FINAL PREWHERE recipient_fid = account
  WHERE ${period} AND action_type IN ('reply', 'like', 'recast') AND fid != account
)
WHERE operation IN ('merge', 'prune')
  AND ((type = 1 AND parent_fid = account) OR (type = 3 AND target_fid = account))
  AND cast_hash IN (
    SELECT hash FROM snapchain.messages FINAL PREWHERE fid = account AND type = 1
    WHERE timestamp >= toUnixTimestamp(toDateTime({start:Date}, 'UTC')) - 1609459200
      AND timestamp < toUnixTimestamp(toDateTime({end:Date}, 'UTC') + INTERVAL 1 DAY) - 1609459200
      AND operation IN ('merge', 'prune') AND empty(parent_hash)
  )
GROUP BY cast_hash
ORDER BY interactions DESC, cast_hash
LIMIT 1`;

export const yearReviewPostSql = `
SELECT substringUTF8(text, 1, 512) AS text, timestamp
FROM snapchain.messages FINAL
PREWHERE fid = {fid:UInt64} AND type = 1 AND hash = {hash:String}
WHERE operation IN ('merge', 'prune')
LIMIT 1`;

export const yearReviewMutualSql = `
WITH {fid:UInt64} AS account, ${interactionEventsSql}
SELECT toString(peer) AS fid, countIf(outgoing = 1) AS sent,
  countIf(outgoing = 0) AS received, least(sent, received) AS mutual
FROM (
  SELECT DISTINCT peer, ts, hash, outgoing FROM events
  WHERE peer != 0 AND peer != account
    AND ts >= toUnixTimestamp(toDateTime({start:Date}, 'UTC'))
    AND ts < toUnixTimestamp(toDateTime({end:Date}, 'UTC') + INTERVAL 1 DAY)
)
GROUP BY peer
HAVING mutual > 0
ORDER BY mutual DESC, peer
LIMIT 7`;

// Same positive-score ordering as Top Casters. Use one year-to-date pass for both directions.
// The last two items give the words and people slides a labeled, network-wide comparison.
export const yearReviewRatingsSql = `
SELECT metric, score, position AS rank FROM (
  SELECT metric, fid, score, row_number() OVER (PARTITION BY metric ORDER BY score DESC, fid ASC) AS position
  FROM (
    SELECT fid, [sum(casts), sum(replies_sent), sum(recasts_sent), sum(likes_sent),
      sum(replies_received), sum(recasts_received), sum(likes_received),
      sum(casts) + sum(replies_sent), sum(mentions_received)] AS scores
    FROM farcaster.top_casters_daily
    WHERE day BETWEEN {start:Date} AND {end:Date} AND fid > 0
    GROUP BY fid
  )
  ARRAY JOIN arrayEnumerate(scores) AS metric, scores AS score
  WHERE score > 0
) WHERE fid = {fid:UInt64}`;

// The daily activity snapshot can trail the review just after midnight UTC.
// Read the uncovered tail only, keeping account membership and active days on the same cutoff.
export const yearReviewCalendarRanksSql = `
WITH (SELECT max(end) FROM snapchain.year_review_activity_daily) AS last_day
SELECT days_active, count() AS accounts FROM (
  SELECT fid, length(days) AS days_active
  FROM (
    SELECT fid, groupUniqArray(day) AS days FROM (
      SELECT fid, day FROM snapchain.year_review_activity_daily WHERE day BETWEEN {start:Date} AND {end:Date}
      UNION ALL
      SELECT fid, toDate(timestamp, 'UTC') AS day FROM snapchain.action_messages FINAL
      WHERE fid > 0 AND timestamp >= toDateTime(last_day + 1, 'UTC') AND ${period}
    ) GROUP BY fid
  )
) GROUP BY days_active ORDER BY days_active DESC`;

// Cache score frequencies per cutoff, independent of the reviewed FID.
// Independent queries bound the memory needed by uniqExact on large audiences.
export const yearReviewPeopleRanksSql = `
SELECT score, count() AS accounts FROM (
  SELECT if(action_type='reply', parent_fid, target_fid) AS recipient, uniqExact(fid) AS score
  FROM snapchain.action_messages FINAL
  WHERE ${period} AND action_type IN ('reply','like','recast') AND fid > 0 AND recipient > 0 AND recipient != fid
  GROUP BY recipient
) GROUP BY score ORDER BY score DESC`;

// A single yearly row per FID preserves distinct peers across repeated follow cycles.
export const yearReviewFollowRanksSql = `
SELECT metric + 9 AS metric_id, score, position AS rank FROM (
  SELECT metric, fid, score, row_number() OVER (PARTITION BY metric ORDER BY score DESC, fid ASC) AS position
  FROM (
    SELECT fid, [followed, unfollowed, followed_you, unfollowed_you] AS scores
    FROM farcaster.unique_follow_counts_yearly
    WHERE year = toYear({end:Date}) AND through = {end:Date}
  )
  ARRAY JOIN arrayEnumerate(scores) AS metric, scores AS score
  WHERE score > 0
) WHERE fid = {fid:UInt64}`;

export const yearReviewChannelRanksSql = `
SELECT channel, score, position AS rank FROM (
  SELECT channel, fid, score, row_number() OVER (PARTITION BY channel ORDER BY score DESC, fid ASC) AS position
  FROM (
    SELECT fid, indexOf({urls:Array(String)}, hex(SHA256(ifNull(parent_url, '')))) AS channel, count() AS score
    FROM snapchain.action_messages FINAL
    WHERE ${period} AND action_type = 'cast' AND fid > 0 AND notEmpty(parent_url) AND channel > 0
    GROUP BY channel, fid
  )
) WHERE fid = {fid:UInt64}`;
