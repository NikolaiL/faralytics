# Year in Review visual plan

December 12, 2026. Implemented in the local preview. See [YEAR_IN_REVIEW.md](YEAR_IN_REVIEW.md) for the metric definitions, access controls, file map and deployment checks. The review remains outside navigation pending launch approval.

## Design decisions

Let one fact lead each chapter. Keep the Faralytics arrow, dark background, purple scale and citron highlights. Personalize the fireworks with account data while keeping their motion subtle. Respect reduced motion.

1. **What you did** opens with original casts, three supporting figures and a daily calendar. The caption gives the percentage of completed days with activity and the longest streak. A dedicated activity slide would repeat the calendar.
2. **How people responded** pairs response metrics with an actual post and its publication time.
3. **How you’ve connected** groups new and lost connections by direction.
4. **Your channels** uses a ranked bar list and a total for original channel posts.
5. **Your words** uses the same word selection on the web and in artwork.
6. **The Magnificent Seven** uses portraits and explains the lower-of-two-counts rule.
7. **Your 2026, captured.** shows a personal highlight and the three actual outputs. “Here’s to 2027!” works as a closing toast after the recap, where it cannot be mistaken for the review year.

Each chapter includes rankings where data is available. Channels show position within each channel. Your words shows the combined posting rank. The peer chapter includes a separate mentions rank. Progress bars animate on screen. Share images use compact rank and Top labels for original casts, replies sent and likes received. The square NFT also shows response and connection ranks, active-day percentage and rank, and the leading channel position. Rankings appear only when the snapshot matches the cutoff and score. The two social images omit active days.

The desktop and mobile versions keep navigation above the changing content. Calendar months wrap into two halves on small screens. Captions wrap between statistics. A separate preview for each format makes the differences visible before the user shares or mints.

## Research and what transfers

Reviewed official product descriptions and publicly visible artwork; these are references, not evidence that a particular design will improve Faralytics conversion. No personal Spotify/YouTube account histories were accessed.

| Reference | Observed pattern | Application to Faralytics |
| --- | --- | --- |
| [Spotify Wrapped 2026](https://newsroom.spotify.com/2026-12-02/2026-wrapped-user-experience/) | Personal moments use varied imagery/compositions; the product includes trading cards and evolving-history stories. | Alternate statistics, post content, portraits and words. Tie motion to the reveal rather than running the same decoration everywhere. |
| [YouTube Recap 2025 visual examples](https://blog.youtube/news-and-events/youtube-recap-2025/) and [2026 overview](https://blog.google/products-and-platforms/products/youtube/youtube-recap-2026/) | The 2025 artwork separates identity/percentile portraits from ranked-list cards. The 2026 overview emphasizes creators, interests and habits. | Make the profile and meaningful personal highlights prominent; put one clear takeaway on each composition. The inspected detailed artwork is 2025, not an authenticated 2026 walkthrough. |
| [Duolingo's Year in Review design retrospective, 2022](https://blog.duolingo.com/year-in-review-behind-the-scenes/) | Its team reports that highlighting percentiles encouraged sharing, while learner-style cards gave people outside the highest ranks another way to share. | Include rank context, but also give ordinary accounts a rewarding personal artifact. Do not make the experience depend on being in a top percentile. |
| [Strava Year in Sport 2026](https://stories.strava.com/it/articles/inside-year-in-sport-2026-your-whole-year-in-one-deck-of-cards) | A collectible-card direction, prominent brand color and independently shareable cards. | Give the NFT a deliberate collectible composition and create feed artwork that remains legible when reduced. |

These are transferable principles, not a request to copy their typefaces, illustrations, slogans, personas or card rarity systems.

## Channels: storage and verified feasibility

The official [Snapchain message definition](https://snapchain.farcaster.xyz/reference/datatypes/messages#_3-1-castaddbody) stores `parent_url` or `parent_cast_id` in the cast's parent union. JSON APIs call these `parentUrl` and `parentCastId`. A reply normally points to another cast, so its channel is not necessarily present on the reply itself.

Our live schema already stores:

- `snapchain.messages.parent_url` as `String`, plus `parent_fid`/`parent_hash`.
- `snapchain.action_messages_by_fid.parent_url` as `Nullable(String)`, plus parent identifiers.
- No precomputed root-channel field was found on those tables.

Root-cast counting needs no new index or migration based on this probe. Use the existing actor-indexed table and `FINAL`, group original casts by parent URL, then resolve URLs against a cached channel directory. The public Farcaster channel directory returned successfully during research. The directory mapping has a one-day cache. Unavailable metadata leaves the recap usable.

Measured read-only query:

```sql
SELECT ifNull(parent_url, '') AS parent_url, count() AS casts
FROM snapchain.action_messages_by_fid FINAL
PREWHERE fid = {fid:UInt64}
WHERE action_type = 'cast'
  AND timestamp >= toDateTime({start:Date}, 'UTC')
  AND timestamp < toDateTime({end:Date}, 'UTC') + INTERVAL 1 DAY
GROUP BY parent_url
ORDER BY casts DESC;
```

For FID 366713, January 1–December 11: **755ms wall-clock including network**, 880 original casts, 829 with an empty parent URL, and 18 distinct nonempty parent URLs. These are **not automatically 18 channels**. Some are token-scoped `eip155:.../erc20:...` contexts. Confirmed examples after directory matching:

| Channel | Original casts |
| --- | ---: |
| `/viniapp` | 13 |
| `/devcon` | 4 |
| `/farcon-rome` | 3 |
| `/framedl-pro` | 3 |
| `/dev` | 2 |
| `/ethglobal` | 2 |
| `/farcaster` | 2 |

This is one timing sample, not a server-only latency or load benchmark. Channel URLs can be website URLs, legacy `chain://` identifiers or current `/~/channel/` URLs. Do not infer names from the last path segment of arbitrary URLs. Preserve unknown contexts separately; channel metadata is current directory metadata, not necessarily the historical name/icon at posting time.

The December 11 recap for FID 366713 resolved 34 original posts in 11 channels. It kept 829 empty-parent posts and 17 unmatched contexts separate. Future work on replies would require following the thread to its root, including roots outside the review year. Missing ancestry must stay unknown.

## Acceptance checks

- Verify all seven chapters on narrow and wide screens, arrow keys and reduced motion.
- Check that the first slide and NFT use the same daily scale and mask future dates.
- Check all three exports with and without matching rankings. Confirm no active-day count appears on any export.
- Verify signed crawler access independently of an interactive unlock. Match the NFT preview to the prepared package without submitting a transaction.
