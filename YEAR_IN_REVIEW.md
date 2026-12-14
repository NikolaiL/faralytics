# Year in Review

Implementation reference, updated December 13, 2026. This documents the Year in Review feature and the shared work it depends on. Code remains the authority when changing behavior.

See the [visual plan and research](YEAR_IN_REVIEW_VISUAL_PLAN.md) for the design decisions behind the eight chapters and three artwork formats.

## Availability and scope

- Route: `/year-in-review`, intentionally absent from the app menu and tabs. Public by direct link from December 12, 2026. Keep the review itself unlisted until separately requested. The review includes the shared Faralytics navigation with the reviewed FID, using desktop tabs and the mobile bottom menu.
- This is the **2026 edition**, not a generic year selector. `yearReviewYear` and `yearReviewStart` live in [year-review.ts](packages/nextjs/lib/year-review.ts); the database migration also contains fixed 2026 boundaries.
- Supports username/FID lookup, the existing search dropdown/PFP behavior, and the current Farcaster user's own account through the shared search control. No default personal profile.
- A resolved public URL is `/year-in-review?user=<fid>`. The page, review API and image routes also accept `?fid=<fid>`. A nonempty `user` takes precedence. Legacy page/API `end` parameters are ignored; the page always loads the current 2026 review. FIDs remain positive UInt64 strings. Sharing adds `ts` and, during protected preview, a signed `share` parameter.
- The default cutoff is **yesterday UTC**, capped at December 31, 2026. Explicit cutoffs must be valid completed UTC days in 2026. Future and incomplete days are rejected.
- The cutoff remains in data, image URLs and NFT metadata. It is omitted from public page links. The visible “Through … UTC” subtitle was deliberately removed from the page and NFT/share artwork.
- All statistics describe **captured history**. Pruned or deleted history may be missing; preserve the web/source coverage disclosure. At the user's December 12 request, artwork footers show a rendering timestamp instead of this disclosure.

## Chapters and interaction

The review has seven content chapters and a finale. Personalized chapters and artwork use the reviewed account’s first-person perspective. Keep titles and follow labels in `sectionNames` and `reviewConnectionStats` in `lib/year-review.ts`, since the rank lookup also uses the follow labels. The generic invitation still addresses the visitor.

| Chapter | Contents |
| --- | --- |
| What I did | Choose original casts, replies, recasts or likes sent. Group by Month, Hour or Weekday. Tap any spoke to inspect its count. |
| My activity | Filter by action type, then choose a month to see active days and the busiest date. The header shows the annual active-day percentage and longest streak for that filter. The active-day rank applies only to All actions. |
| How people responded | The response clock shows likes, replies, recasts and distinct people by Month, Hour or Weekday. Mix shows the ring and response shares. A full-width Most engaged post shows text, UTC posting time, interaction count and a cast link. On mobile the link uses a single external-link icon with a 44px tap target and an accessible label. Desktop retains the visible label. |
| How I connected | Compare follow and unfollow counts in both directions on a shared scale. Hatching marks unfollows. Tap a count to see the matching people, newest first. |
| My Channels | Show only posts in recognized channels, with the total, channel count, five most used channels and posts in other channels. Keep main-feed and unmatched counts internal. |
| My words | Word cloud with up to 40 words. |
| My Magnificent Seven | Up to seven peers ranked by `min(sent, received)`. Each portrait is paired with sent and received counts, two small bars and the mutual score. |
| Share my recap | The arrow becomes a Christmas tree above “Happy New Year! 2027”. Full recap sharing, minting and coffee controls sit underneath. |

The loaded review fills the dynamic viewport. Previous and Next stay below the chapter and above the mobile app menu. A progress strip and a page counter or numbered buttons track position. Keyboard arrows outside editable controls and horizontal swipes navigate between chapters. Changes focus the new heading. Changing accounts resets the chapter and cancels obsolete requests. Each populated chapter has a Share & mint action. The finale keeps the entire recap and the coffee action. The info button beside the year opens the data coverage disclosure.

The chapter uses container queries to adapt to the available space after safe areas, the header, shared navigation and pager. Long posts and oversized content can scroll inside the chapter without moving the controls.

The calendar uses `data.days` from the outgoing query. The twelve Sunday-first calendars use the same logarithmic color scale based on the busiest day in the year. Default to all outgoing actions. Offer recorded types only. Posts are original casts, and follows count actions here. The connection chapter counts distinct people. Outline dates beyond the cutoff and disable future months. Start on the month with the most actions, taking the earlier month for ties. Selecting a month updates its active days, elapsed days and peak date. Swiping over a calendar still navigates between chapters. Divide active days by the inclusive day count from January 1 to the cutoff and round to at most one decimal place. Drop “so far” at December 31. When there is no activity, show an empty state.

## Design and motion

The eight interactive chapters alternate dark and light palettes. The shared navigation, arrow logo and static exports retain Faralytics branding. Chapter art follows the data, with a seeded sky for the account and a fixed visual theme per chapter so backtracking stays predictable. The web page and Farcaster, X and NFT chapter exports share the gradient, ink and accent colors in `lib/review-theme.ts`. The static SVG in `components/ReviewSky.tsx` reuses the web pattern and seeded stars, scaling them to each aspect ratio. Chapter images use the monochrome OgLogo variant in the chapter accent color. Only the arrow pixels and wordmark appear, directly on the chapter background. The full recap retains its own design.

| Chapter | Palette and motion |
| --- | --- |
| What I did | Violet and citron. Spokes made of heatmap cells grow clockwise. The selected period and its exact count appear in the center. |
| My activity | Mint and lavender. A check mark draws onto a calendar as the months appear in order. |
| How people responded | Coral and plum. A heart lifts from an envelope, the clock fills with square cells, and the featured post settles into place. |
| How I connected | Midnight, teal and mint. The two directions enter from opposite sides and glasses clink. |
| My Channels | Tangerine and gold. Ornaments swing and ranked bars grow in sequence. |
| My words | Plum with multicolor lettering. The canvas reveals the most frequent words first over 1.15 seconds. |
| My Magnificent Seven | Periwinkle and sky blue. Seven stars connect as the portraits appear. |
| Finale | Violet with citron lettering, rotating rays and a single play of the arrow-to-tree animation. |

The chapter entry direction follows Previous and Next. All decorative animation respects reduced motion. The optional `recap` flag on `WordCloudCanvas` controls only the review's reveal and palette. The standalone Time Machine keeps its own behavior.

### Connection lists

`GET /api/year-in-review/connections` requires interactive access. Pass the resolved FID, completed UTC cutoff and one of `followed`, `unfollowed`, `followedYou` or `unfollowedYou`. The first two use the actor index and the last two use the recipient index. Group by peer before paginating, with the latest timestamp for each matching action in the review period. These are historical events. One person may appear in both the followed and unfollowed lists. Return 30 records per page with a descending Unix-second and UInt64 FID cursor. The dialog links to Farcaster profiles and uses the timeline timestamp toggle for exact UTC dates.

### Interactive charts

[ReviewCharts.tsx](packages/nextjs/components/ReviewCharts.tsx) displays streamed data using native buttons, CSS and SVG. [review-charts.ts](packages/nextjs/lib/review-charts.ts) groups the existing outgoing daily rows into up to twelve monthly records in the first stream chunk. This adds no database queries. The core cache key is `year-review-core-v7`. Earlier payloads without monthly data still show totals and the calendar.

- Start with original casts by month. January is at one o’clock and December at twelve. Hour uses 24 UTC hours starting at midnight. Weekday starts on Monday. Each spoke grows linearly from zero at the inner edge to the largest value in the selected series. Partial cells preserve fractional lengths. Mark incomplete months in the caption and disable future slots.
- The first maximum is selected by default. The peak caption lists both names for a two-way tie and shows a count of additional peaks for larger ties. Keyboard focus and taps update the center independently of the peak caption. On narrow SVG sectors, use the exact touch coordinates to avoid adjacent-target snapping. Preserve swipes between chapters.
- The core query uses ClickHouse `GROUPING SETS` to get calendar days and hours in one scan. Partition on `grouping(day)` before computing any totals. Use the daily rows for weekdays, months, calendar data and annual totals. The overview stream carries zero-filled `hours` and `weekdays` alongside `months`. Keep hours and weekdays out of NFT metadata and the static exports.
- The overview stream includes `dailyByType` arrays aligned with the sparse rows in `days`. The existing outgoing query counts each type by UTC day. Other actions account for remaining rows. Switching filters recalculates all calendar stats locally, including streaks crossing month boundaries. Keep a manually chosen month, otherwise follow the busiest month of the selected type. Static exports and NFT metadata omit these arrays.
- The response clock shares the outgoing clock component. It starts with Likes by Month. The incoming query uses UTC response timestamps and four grouping sets for the year, month, hour and weekday. Classify rows with `grouping(month_num, utc_hour, weekday_num)` so midnight stays distinct from annual totals. Compute `uniqExact(fid)` separately in every group. One person can appear in multiple slots. Never sum unique people to infer the yearly figure.
- The counts cache key is `year-review-counts-v2`. The counts stream includes `responseClock` for instant view changes. Static artwork and NFT metadata retain the yearly figures alone. Older payloads without the clock still display Mix.
- Only likes, replies and recasts contribute to the response total. The legend shows exact counts, shares and ranks. When all three are zero, leave the ring empty and show dashes for shares.
- The four connection bars use a single maximum. Each count deduplicates accounts independently. People can appear in both categories, so subtracting these bars would give an unreliable net change.
- All seven pairs of sent and received bars use the same maximum across both directions. Keep their exact text counts on short displays where the bars are hidden.
- `@number-flow/react` animates counts on entry. Keep ranks static and use percentages only for labeled proportions. Support keyboard focus, reduced motion and minimum 16px text inputs.

Firework particles burst outward in all directions and fade slowly.

- `YearReviewFireworks` uses SVG scenes and optional particle groups, with purple/lavender/citron pieces.
- Use quiet particle motion behind the hero and finale.
- CSS uses a 13-second staggered cycle, peak opacity at 12%, faded out by 60%, then an idle interval.
- Pieces translate/rotate from a shared burst origin. Placement is deterministic, so server/client markup agrees.
- `prefers-reduced-motion` disables animation and leaves a static decoration.
- OG/NFT artwork uses the same scene variants **without animated particles**. PNGs remain static.
- Once a review loads, `yearReviewVisualSeed` derives a deterministic visual fingerprint from the FID, activity totals and words. The web, FC/X images and square NFT use it to vary firework scenes, locations, size and ray count. These are decorative signatures, not quantitative charts.

The rejected zoom-in/zoom-out treatment is not the intended effect.

## Metric definitions and query sources

[year-review-data.ts](packages/nextjs/lib/year-review-data.ts) assembles the review using parameterized SQL from [year-review-queries.ts](packages/nextjs/lib/year-review-queries.ts). Independent reads run concurrently. All renderers use `readYearReview`, which combines totals cached for **900 seconds** in separate groups with ratings cached separately for **300 seconds** (`year-review-top-casters-v1` and `year-review-follow-ranks-v1`). The HTTP data response is private/no-store despite these server-side caches.

| Data | Source and meaning |
| --- | --- |
| Outgoing activity | `snapchain.action_messages_by_fid FINAL`, grouped by UTC day. Count action types for casts/replies/recasts/likes. All captured action types contribute to active days and streaks; these are not cast-only streaks. Zero-fill the review period before summarizing. |
| Responses | Count captured positive replies, recasts and likes received in the review period on all content, including replies and older posts. Use `snapchain.received_actions FINAL`, exclude self and zero FIDs, and count by response time. A later unlike does not subtract a captured like. |
| Distinct people | Unique non-self accounts that sent one or more of those responses over the full period. |
| Most engaged post | Separate original-post highlight. Count surviving direct replies and the final like and recast state per actor and original. Exclude deleted replies, deleted originals, self-actions, unlikes and removed recasts. Both timestamps must be in the review period. Show the highest-scoring post, UTC publication time and up to 512 characters. The cast opens via SDK `viewCast` or URL fallback. |
| Follow figures | Read the four unique counterpart counts from `farcaster.unique_follow_counts_yearly` at the matching cutoff. Otherwise use `uniqExactIf` on the actor and recipient indexes. An account can appear in both follow and unfollow counts. |
| Channels | Group original casts from `snapchain.action_messages_by_fid FINAL` by `parent_url` for the same FID and UTC window. Resolve exact URL matches through the [Farcaster directory](https://api.farcaster.xyz/v2/all-channels), merge aliases by channel ID and rank before taking five. Count empty and unmatched parents separately. No reply ancestry inference. |
| Words | Shared `readWordCounts` query over captured text, using Farcaster epoch seconds and the review cutoff. Shared stopword/token rules, plural normalization and short-word filtering apply; exact GM/GN are explicitly retained and displayed uppercase. |
| Magnificent Seven | Shared `interactionEventsSql` combines outgoing reply/mention/reaction/follow actions, received actions and incoming mentions. Includes unlike/unrecast/unfollow actions as well as positive actions. Deduplicate `(peer, timestamp, hash, direction)`, exclude self/zero peers, filter to the year, rank by the smaller direction count and retain seven with a positive mutual score. A reply that also mentions its recipient counts once for that peer. |
| Coverage | `farcaster.dataset_status`, with an incomplete-history fallback if unavailable. |

Channel parent rows are cached for 15 minutes per FID and UTC cutoff. A failed ClickHouse read gets one retry. Only successful rows enter the cache. The Farcaster directory uses a compact, compressed daily Next.js data cache entry. Each warm instance shares one in-flight read, reuses the decoded index for 15 minutes and keeps the last good index if refresh fails, checking again after one minute. The upstream request has a 9.5-second timeout and a 16 MB response limit. Reviews without nonempty parent URLs skip the directory. Channel ranks are optional and cached independently for one hour. Avatar thumbnails are cached separately for 900 seconds.

If channel data is unavailable, the stream can still finish the rest of the review. The **Retry channels** button requests only `/api/year-in-review?part=channels&user=<fid>&end=<completed UTC day>` using the same access checks and cutoff as the open recap. A valid zero-channel result is distinct from an outage. Never cache the stream's `channels: null` fallback.

### Progressive loading

The interactive client requests `/api/year-in-review?user=<fid>&stream=1`. Each newline-delimited JSON record supplies one part of the same recap. Display the profile, activity and calendar first. Counts, words/peers, channels, positions, distinct-responder rank and the featured post can arrive independently. Reserve rank strips during loading and keep unfinished sections in a loading state. The share copy needs counts and peers. Wait for completion before enabling the artwork and mint flow. A new lookup cancels and isolates the previous stream. A late error retains loaded sections and offers Retry. Ordinary JSON clients and artwork still await the assembled result.

The profile/activity/coverage, received/follow counts, word/peer and channel groups each cache for 15 minutes. The featured post caches separately for an hour by FID and cutoff. With `CAST_ENGAGEMENT_DAILY=1`, use [migration 009](db/clickhouse/009_cast_engagement_daily.sql) for an exact cutoff and show the ten most engaged original posts below the empty search form via `?global=1`. There is no global raw fallback. The [writer rollout checklist](db/clickhouse/README.md#daily-cast-engagement-and-global-top-posts-009) covers verification, enablement and rollback. Production enabled the switch on December 12, 2026 after verifying the backfill and all ten global leaders. Refresh runs at 00:03 UTC.

## Rankings and ClickHouse snapshots

All eight chapters and all three artwork formats use the same server-side review data. Only the numeric rank is displayed. The two social formats show three positions. The square NFT shows activity, responses, follows and the leading channel's posting rank when available. Zero scores and mismatched or missing ranking results omit the label.

- [005_top_casters.sql](db/clickhouse/005_top_casters.sql) supplies hourly `farcaster.top_casters_daily` rows. Sum by FID from January 1 through the last complete UTC day. For positive scores, order by descending score then ascending numeric FID, matching Top Casters. SQL slots 1–7 are original casts, replies sent, recasts sent, likes sent, replies received, recasts received and likes received. Slot 8 combines original casts and replies for My words. Slot 9 shows mentions received on The Magnificent Seven, independently of the peer list and its mutual scores.
- [008_unique_follow_counts.sql](db/clickhouse/008_unique_follow_counts.sql) supplies slots 10–13 for distinct people followed, unfollowed, following the subject and unfollowing the subject. Refresh runs daily at 00:01 UTC. Use the exact year and cutoff. Older cutoffs and the window before refresh can still show figures without their ranks.
- Existing API responses retain the computed percentile fields for compatibility. The denominator `N` is the number of distinct accounts with any outgoing activity during the review period. Read the daily table in [004_year_review_ratings.sql](db/clickhouse/004_year_review_ratings.sql), supplemented by days beyond its last snapshot from `snapchain.action_messages FINAL`. This covers the daily 02:00 UTC refresh gap. The old eight-score and histogram snapshots have different response definitions and are no longer used by the recap.
- Active days and distinct responders use frequency tables cached per cutoff for one hour. Equal scores share the first position and the Top percentage includes all ties. Count unique responding FIDs over the full period. Summing daily distinct counts would double-count people.
- Each top channel shows the subject’s position among authors posting original casts in that channel. The query matches directory URLs by SHA-256 digest and checks the channel score before showing the position. No network-wide percentile is attached to channel ranks.
- The best rank from What I did and How people responded provides context when a later content chapter lacks its own eligible score. The finale omits this line.

## Mention pipeline and materialized-view decisions

The review's mutual ranking and Top Interactions now use a compact incoming-mention table rather than scanning wide raw messages. This shared prerequisite lives in [db/clickhouse/README.md](db/clickhouse/README.md):

- `001_mention_messages.sql`: `snapchain.mention_messages`, a versioned `ReplacingMergeTree` keyed by `(fid, hash)`, and insert-triggered capture of all cast/reply versions, including empty mention arrays.
- `002_mention_messages_backfill.sql`: backfill partitions 0–15 sequentially, after installing capture. Replay overlap is safe because the latest version wins.
- `003_mention_totals.sql`: replacement refresh at **01:00 UTC** and public daily/monthly/yearly totals. Deduplicate before aggregating; exclude self/zero/repeated tags, revoked/deleted messages, active cast removals and future events; retain captured pruned messages.
- Peer ranking reads individual mention events, not those aggregated totals, because it needs peer, time and hash. The pairwise Friendship timeline was not replaced with totals.

An insert-triggered sum over a replacing source does not automatically undo earlier versions or duplicate deliveries. Hence version-preserving capture plus replacement refreshes, rather than additive counters assumed to be replay-safe. The work added mention totals and the recap-specific ranking snapshots; it did **not** introduce a complete generic daily/monthly/yearly cube for every action metric.

Historical implementation measurements from November 9 (not a fresh benchmark): daily ranking refresh about 2.7s, score refresh 47.3s and histogram 0.1s for roughly 1.83 million active accounts; initial mention-total refresh about 13.4s. Re-measure against current data before changing cadence or resource limits.

## Public access and crawler-safe sharing

All settings below are **environment variable names only**. Never record actual passwords, signing secrets or credentials in this file, Git, logs or AgentMemory.

| Setting | Behavior |
| --- | --- |
| `YEAR_REVIEW_PASSWORD` | Optional preview lock when the public flag is off. Stored server-side only. |
| `YEAR_REVIEW_ENABLED=1` | Production release setting. Bypasses the preview password and cookies on the page, data, artwork and mint routes. New links need no signature. |
| `YEAR_REVIEW_PREVIEW=1` | Allows a Vercel preview environment without a password. Local development is also allowed without these flags. |
| `YEAR_REVIEW_SHARE_SECRET` | Signs protected share links so crawlers can render metadata/artwork without an interactive password session. |
| `NEXT_PUBLIC_URL` | Public origin used to build metadata and image URLs. |

Production without a password or a release flag returns a hidden route. Keep the page `noindex`/`nofollow` as currently implemented. Minting is enabled for a public release or configured password preview; an unconfigured local preview is artwork-only.

`POST /api/year-in-review` handles the optional preview password form, bounds input size, uses timing-safe comparison, sets HttpOnly unlock cookies and redirects with 303 while retaining the selected user. Ordinary browsing uses `faralytics-year-review` with SameSite Lax. HTTPS additionally sets `__Host-faralytics-year-review-embedded`, Secure, SameSite None and partitioned, so unlocking works in Farcaster's cross-site iframe. Do not remove that embedded cookie or introduce framing-blocking headers.

`GET /api/year-in-review` requires interactive access, resolves the account and returns recap, optional ratings and `sharePath`. `401` means locked, `404` hidden. It retains `withErrorReporting`/`reportServerError`.

During password preview, the server signs the FID, cutoff and millisecond timestamp with HMAC. New `share` tokens contain the cutoff and signature (`YYYY-MM-DD.<signature>`), keeping the separate `end` parameter out of public links. Legacy signatures plus an explicit image/share cutoff remain supported. Signed URLs expose only the selected recap metadata/image to recipients and crawlers, **not** an interactive unlock. Their miniapp launch URL omits the signature and cutoff and requires the preview password only in locked environments. The landing page loads current 2026 data while signed artwork retains its cutoff. Tokens currently have no expiry check; rotating the signing secret invalidates old signatures. If the signing secret is missing, the UI reports unavailable sharing instead of producing a broken preview.

The domain manifest at `/.well-known/farcaster.json` remains shared with the rest of Faralytics. On the public page, a bare `/year-in-review` launches the empty search page and uses `GenericYearReviewOg` in both formats without querying a profile. With an account, the launch URL preserves the account and both images use its generated recap.

The HTML page emits Open Graph, `twitter:card`, `fc:miniapp` and legacy `fc:frame` tags. Image routes accept `farcaster.png` (1200×800) and `x.png` (1200×600). Preserve user, cutoff, timestamp and signature in image URLs. Signed/public images cache for 300 seconds; cookie-only previews are private/no-store.

Inside Farcaster use native `composeCast`; elsewhere use the web composer. X uses its intent URL, and copying shows the shared toast. A matching Farcaster viewer FID gets “Here is my 2026 in review.” Other shares name the reviewed account. Both include the percentage of completed days with activity, original posts and likes received. Own-account Farcaster shares can tag up to seven valid Magnificent Seven usernames, bounded to 320 UTF-8 bytes including statistics and credits. Other-account shares do not tag peers. X omits the Magnificent Seven section, strips body mentions and uses platform-correct credit handles:

- Farcaster: `@nikolaii.eth` and `@viniapp`.
- X: `@NikolaiLeb` and `@viniapp_xyz`.

The Farcaster desktop composer decodes the text parameter a second time. In `yearReviewComposerUrl`, escape literal percent signs before passing text to `URLSearchParams` so `92.5%2525` displays as `92.5%`. Leave native SDK text, X text and the embedded URL alone.

## Recap artwork and minting

### Sharing and minting a single chapter

Each of the seven data chapters opens its own preview gallery. The NFT confirmation flow is shared with the finale. The pager shows the share icon alone on mobile and adds the Share & mint label on desktop. The accessible name remains available at every width. Back to chapter preserves the choices. The zoomed calendar also lets you share the selected month directly. Full year clears the month. The action is disabled for empty lists or while their data loads.

- Use `chapter=outgoing|activity|responses|connections|channels|words|people`. A link without a chapter retains the complete recap card.
- Outgoing and responses accept a `metric`, a `view` of `month`, `weekday` or `hour`, and an optional `slot`. January and Monday are 1, midnight UTC is 0. Share links include the highlighted slot even for an automatically selected peak. The response ring uses `view=mix`. Activity uses the calendar action as the metric and `view=year` or `view=month&slot=6` for June.
- `lib/review-selection.ts` validates and serializes these choices for the page, Farcaster launch, both image routes and NFT preparation. Only the owner’s Farcaster people share tags the Magnificent Seven. X keeps its own creator credits.
- `components/ChapterArtwork.tsx` renders a focused 1200×800 Farcaster image, 1200×600 X image or 1200×1200 NFT. The client adds `chapterQuery` to the existing year-review preparation request. The server resolves the data, creates the artwork and records the selection, cutoff and relevant series in the immutable metadata. The landing page stays live. Cached response, connection, word and mutual queries are separate so a chapter can skip unrelated work.

### Complete recap

The finale uses an accessible heading without visible title text. The transparent, silent 320 × 360 animation in `public/review-tree.webp` includes headroom for the star’s halo. The reduced-motion source is `public/review-tree-still.webp`. Show the tree as soon as the user reaches the finale, even if the last data sections are still streaming. The tree is only for the interactive finale.

The client keeps one timestamped share path per lookup. Once the stream completes and the viewer has moved beyond the first chapter, send a low-priority HEAD request for the complete Farcaster image. Warm X in the last two chapters. Skip these requests on Save-Data and 2G connections. HEAD runs the image handler without transferring the PNG. The handler checks access and signatures before reading the five-minute rendered PNG cache keyed by FID, end day and format. Individual chapters still render on demand. Keep native and web composer launches inside the user gesture. Prepare the full NFT on mint intent only.

The two social images come from `prepareYearReviewOg`. The NFT artwork comes from `prepareYearReviewSquare`. All use the same profile, daily cutoff, matched ratings and visual seed.

In chapter exports, tapping a loaded preview opens a modal gallery at that format, sized to the available viewport with the full image visible. Swipe horizontally, use Previous and Next, or press the arrow keys to cycle through eligible formats. Tap the artwork to toggle the controls. Close or Escape returns focus to the chapter preview with the last viewed format selected. Keep gallery gestures isolated from chapter navigation. Use the same preparation promise for the NFT preview, gallery and mint flow.

All three previews show a centered spinner above “Generating recap image…” until the image loads or a retry prompt appears. The spinner stays still when reduced motion is enabled.

- Farcaster (1200×800) and X (1200×600) highlight original casts, replies sent and likes received. Each matching snapshot adds a rank below the figure. Both include the word cloud and peer portraits where available. Farcaster also shows the most engaged post and its UTC publication time.
- The square NFT (1200×1200) has a 116px header and matching 88px portraits for the account and Magnificent Seven. It includes the Activity heatmap with future dates masked, the active-day percentage and rank, eight ranked metrics, four ranked follow figures, channel highlights, words, top post and peer portraits when available. Other tools retain their existing formats.
- The two social images omit active days. The square NFT, share text and second chapter show the percentage of completed days. The NFT metadata retains the raw count.
- The canvas and artwork select the same first 40 words via `cloudCanvasWordLimit`. Positions can differ with browser and server font measurements.
- The footer timestamp is the UTC render time. The data cutoff is carried in the request and metadata.

`OnchainActions` uses snapshot `{ kind: "year-review", user: fid, end }` and the label **Mint my 2026 as an NFT**. The existing Base collection is reused; no new review contract is needed. Mint fee is **0.001 ETH** plus wallet network fees. Coffee is **2 USDC**, using native Farcaster send money where supported and the existing browser wallet path otherwise. Existing shared confirmation/confetti behavior applies.

Contract owner/fee and coffee recipient: `0x8D6230427a37986D25Fe4D5B3d0aaEF1b924fEd6`. See [README.md](README.md) for deployed collection and wallet/storage details.

`POST /api/nft/prepare` checks access, validates cutoff and account, rejects empty reviews and palette-compresses the square PNG. The raw-block limit is **256 KiB** and metadata is limited to **64,000 bytes**. The metadata includes year, profile, numeric traits, external review URL and `properties.yearReview` with daily counts, matched ratings and channel data. The finale and mint dialog reuse the same preparation promise so the preview and signed package agree. Failed preparations are retryable. Pending upload recovery retains its original package. Preparing a preview never charges a wallet or pins files. The existing publish flow stores the signed package on IPFS through Pinata.

Run `node scripts/preview-year-review-square.cjs 366713 37` against a local artwork preview on port 3100 with direct access to the review API. It calls the real preparation and social image routes, checks PNG dimensions and the NFT limit and writes samples under ignored `artifacts/year-review-visual-research/`. It excludes signed share paths from the data files.

## File map

| File | Responsibility |
| --- | --- |
| `packages/nextjs/app/year-in-review/page.tsx` | Access screen, hidden/public page and crawler metadata. |
| `packages/nextjs/components/YearReviewExplorer.tsx` | Lookup, navigation, NumberFlow/rank cards, post and controls. |
| `packages/nextjs/components/ReviewMotif.tsx` | Animated inline New Year illustrations for the seven data chapters. |
| `packages/nextjs/components/ReviewSky.tsx` | Decorative SVG scenes and deterministic particles for the intro and eight chapters. |
| `packages/nextjs/components/YearReviewChapters.tsx` | Monthly activity calendars, channels and people. |
| `packages/nextjs/components/YearReviewFinale.tsx` | Tree finale, chapter previews and shared NFT preparation. |
| `packages/nextjs/components/YearReviewFireworks.tsx` | Deterministic scenes and optional burst particles. |
| `packages/nextjs/styles/year-review.css` | Responsive cards, pager, rank strip, fireworks animation and reduced-motion rules. |
| `packages/nextjs/lib/year-review.ts` | Edition, UTC cutoff validation, data types, section labels, share copy and paths. |
| `packages/nextjs/lib/year-review-data.ts` | Cached data assembly, profiles/avatars and rating reads. |
| `packages/nextjs/lib/year-review-queries.ts` | Outgoing, received, follows, top post, channel, mutual and rank SQL. |
| `packages/nextjs/lib/year-review-channels.ts`, `year-review-directory.ts` | Channel aggregation and directory cache. |
| `packages/nextjs/lib/year-review-access.ts` | Environment gates, password comparison and cookies. |
| `packages/nextjs/lib/year-review-share.ts` | Signed crawler-preview URLs. |
| `packages/nextjs/app/api/year-in-review/route.ts` | Password POST and recap GET. |
| `packages/nextjs/components/YearReviewOg.tsx` | Farcaster and X artwork. |
| `packages/nextjs/components/YearReviewSquare.tsx`, `scripts/preview-year-review-square.cjs` | Square NFT composition and local sample checks. |
| `packages/nextjs/app/api/og/year-in-review/[format]/route.tsx` | Authorized image generation and cache policy. |
| `packages/nextjs/app/api/nft/prepare/route.tsx` | Review snapshot artwork and NFT metadata preparation. |
| `packages/nextjs/components/OnchainActions.tsx` | Shared mint and coffee UI/transactions. |
| `packages/nextjs/lib/interaction-ranking.ts` | Shared event selection for the Magnificent Seven. |
| `packages/nextjs/lib/word-cloud*.ts*`, `components/WordCloudTimeMachine.tsx` | Shared text processing, artwork/layout and canvas. |
| `db/clickhouse/001_*.sql`–`004_*.sql` | Mention capture/backfill/totals and review-ranking snapshots. |
| `tests/year-review.test.ts` | Cutoff, UInt64 paths, UTC post formatting and platform-specific share-copy checks. |

## Database operations, verification and deployment

Use the existing **writer/administrator** maintenance connection for schema work; the app's verified-HTTPS ClickHouse reader stays SELECT-only. Never broaden reader credentials or put them in client code. Preserve source ingestion and its cursors/journal. Install mention capture before backfilling; run partitions sequentially with the migration's resource bounds.

Install migrations 004, 005, 008 and 009 on the writer. See [database operations](db/clickhouse/README.md) for the Top Casters and unique follow refreshes. The original 004 chain refreshes in dependency order.

```sql
SYSTEM REFRESH VIEW snapchain.year_review_activity_daily_refresh;
SYSTEM WAIT VIEW snapchain.year_review_activity_daily_refresh;
SYSTEM REFRESH VIEW snapchain.year_review_metric_scores_refresh;
SYSTEM WAIT VIEW snapchain.year_review_metric_scores_refresh;
SYSTEM REFRESH VIEW snapchain.year_review_metric_histogram_refresh;
SYSTEM WAIT VIEW snapchain.year_review_metric_histogram_refresh;

SELECT view, status, last_success_time, read_rows, written_rows
FROM system.view_refreshes
WHERE database = 'snapchain' AND startsWith(view, 'year_review_');
```

`CREATE ... IF NOT EXISTS` does not change an installed view's query or refresh dependency. Apply explicit query/schedule alterations when upgrading existing views; then refresh and verify before deploying readers.

Relevant checks from the repo root:

```sh
yarn test
yarn lint
yarn build
CLICKHOUSE_BIN=/path/to/clickhouse bash db/clickhouse/test-mentions.sh
CLICKHOUSE_BIN=/path/to/clickhouse bash db/clickhouse/test-year-review-ratings.sh
CLICKHOUSE_BIN=/path/to/clickhouse bash db/clickhouse/test-unique-follow-counts.sh
```

The ClickHouse fixtures use isolated databases and cover duplicates/versions, removals, late arrivals, mention exclusions, score/cohort semantics and histogram rankings. They require a native ClickHouse binary; no app dependency should be added for them.

Browser regression checks use the globally installed Playwright: narrow/mobile and desktop layouts; password unlock in normal and Farcaster iframe contexts; chapter navigation/focus; count/rating animations and reduced motion; missing/old-cutoff ranks; native/web share text; unauthenticated signed-link metadata and both PNG sizes; word cloud, top-post timestamp, final tree and reduced-motion artwork, connection lists, share image warming and NFT preparation size. Do not perform real mint/tip transactions as a routine check.

Production deployment uses the existing ViniApp team/project and **local prebuilt** workflow:

```sh
vercel pull --yes --environment=production
yarn vercel:build
yarn vercel:deploy
```

Run from this repo root; project root is `packages/nextjs`, production is `https://faralytics.vercel.app`. Do not deploy source with `vercel --prod`. Keep `packages/nextjs/.env.local` untouched; Vercel settings and ignored `.vercel/` hold production configuration. Verify the domain manifest, cookie-free page and API access, generic and personalized embed launch URLs, both PNG sizes and legacy signed artwork dates after release.

## December 13 usability update

The recap stays unlisted. Tapping a month opens a larger daily calendar for the selected action, with future days disabled. Metric ranks explain their cohort on tap, channel ranks are labeled and connection bars describe their common scale. The Words title stays near the top. The final action identifies the square NFT, distinct from the Farcaster and X preview formats. Shared mobile navigation now has a More menu. Keep the payment action row visible on short screens and verify keyboard focus restoration when closing the dialog.
