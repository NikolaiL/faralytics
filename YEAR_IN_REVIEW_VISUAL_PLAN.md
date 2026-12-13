# Year in Review visual plan

December 13, 2026. Implemented in the local preview. See [YEAR_IN_REVIEW.md](YEAR_IN_REVIEW.md) for the metric definitions, access controls, file map and deployment checks. The review remains outside navigation pending launch approval.

## Design decisions

Let one fact lead each chapter. Keep the Faralytics arrow and use purple and citron as bookends. Alternate vivid light and dark palettes between chapters. Personalize the fireworks with account data while keeping their motion subtle. Respect reduced motion.

1. **What you did** opens with the Faralytics activity grid arranged around a dial. Choose a metric, then Month, Hour or Weekday. The center shows the selected count. The peak stays visible below. January is at one and December at twelve.
2. **Your activity** shows twelve monthly calendars, active-day percentage and longest streak for the chosen action type. The activity rank is for all actions. Select a month to inspect active days and the busiest day.
3. **How people responded** uses the clock in coral and plum to compare incoming likes, replies, recasts and distinct people by month, UTC hour or weekday. Keep the original response ring under Mix and the featured post visible across all views.
4. **How you’ve connected** compares follows and unfollows in two directions using a shared baseline and scale.
5. **Your channels** uses a ranked bar list and a total for original channel posts.
6. **Your words** uses the same word selection on the web and in artwork.
7. **The Magnificent Seven** pairs each portrait with bars for sent and received interactions and explains how the lower count determines the ranking.
8. **Your 2026, captured.** shows the three actual outputs. “Here’s to 2027!” works as a closing toast after the recap, where it cannot be mistaken for the review year.

Each chapter includes rankings where data is available. Channels show position within each channel. Your words shows the combined posting rank. The peer chapter includes a separate mentions rank. Keep numeric ranks next to the values they describe. Share images use compact rank labels for original casts, replies sent and likes received. The square NFT uses a compact header to make room for seven 88px portraits. It also shows response and connection ranks, active-day percentage and rank, and the leading channel position. Rankings appear only when the snapshot matches the cutoff and score. The two social images omit active days.

Each chapter fits the available viewport with a fixed position for Previous and Next below the content. Mobile keeps the shared app menu at the bottom. The illustrations and data animate together on each chapter. Reduced motion shows the finished composition immediately. The calendar uses three, four or six columns based on the available space. The header info button opens the coverage note. Only the finale includes previews, sharing, minting and coffee.

## Research and what transfers

Reviewed official product descriptions and publicly visible artwork; these are references, not evidence that a particular design will improve Faralytics conversion. No personal Spotify/YouTube account histories were accessed.

| Reference | Observed pattern | Application to Faralytics |
| --- | --- | --- |
| [Farcaster Recap 2026](https://farcaster.xyz/miniapps/VRMDF5WRdTOa/farcaster-recap-2026) | Monthly columns, a radial clock, floating portraits and large lead values across eleven cards. | Use square heatmap cells, violet and citron, a centered count and a separate peak label. Keep the other chapters’ aligned bars for comparisons. Keep names and counts beside the portraits. |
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

- Verify all eight chapters on narrow and wide screens, arrow keys and reduced motion.
- Check that the first slide and NFT use the same daily scale and mask future dates.
- Check all three exports with and without matching rankings. Confirm no active-day count appears on any export.
- Verify signed crawler access independently of an interactive unlock. Match the NFT preview to the prepared package without submitting a transaction.
