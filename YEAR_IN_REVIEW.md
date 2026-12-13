# Year in Review

Implementation reference, updated December 13, 2026. This documents the Year in Review feature and the shared work it depends on. Code remains the authority when changing behavior.

See the [visual plan and research](YEAR_IN_REVIEW_VISUAL_PLAN.md) for the design decisions behind the seven chapters and three artwork formats.

## Availability and scope

- Route: `/year-in-review`, intentionally absent from the app menu and tabs. Public by direct link from December 12, 2026. Keep navigation hidden until separately requested.
- This is the **2026 edition**, not a generic year selector. `yearReviewYear` and `yearReviewStart` live in [year-review.ts](packages/nextjs/lib/year-review.ts); the database migration also contains fixed 2026 boundaries.
- Supports username/FID lookup, the existing search dropdown/PFP behavior, and the current Farcaster user's own account through the shared search control. No default personal profile.
- A resolved public URL is `/year-in-review?user=<fid>`. The page, review API and image routes also accept `?fid=<fid>`. A nonempty `user` takes precedence. Legacy page/API `end` parameters are ignored; the page always loads the current 2026 review. FIDs remain positive UInt64 strings. Sharing adds `ts` and, during protected preview, a signed `share` parameter.
- The default cutoff is **yesterday UTC**, capped at December 31, 2026. Explicit cutoffs must be valid completed UTC days in 2026. Future and incomplete days are rejected.
- The cutoff remains in data, image URLs and NFT metadata. It is omitted from public page links. The visible “Through … UTC” subtitle was deliberately removed from the page and NFT/share artwork.
- All statistics describe **captured history**. Pruned or deleted history may be missing; preserve the web/source coverage disclosure. At the user's December 12 request, artwork footers show a rendering timestamp instead of this disclosure.

## Chapters and interaction

The review has six content chapters and a finale.

| Chapter | Contents |
| --- | --- |
| What you did | Original casts lead, supported by replies, recasts and likes sent. The daily Activity heatmap sits here. Its caption shows the share of completed UTC days with activity and the longest streak. |
| How people responded | Replies, recasts and likes received, plus distinct responders. A full-width Most engaged post shows text, UTC posting time, interaction count and a cast link. |
| How you’ve connected | Separate groups for people the account followed or unfollowed and people who followed or unfollowed it. |
| Your channels | Show only posts in recognized channels, with the total, channel count, five most used channels and posts in other channels. Keep main-feed and unmatched counts internal. |
| Your words | Word cloud with up to 40 words. |
| The Magnificent Seven | Up to seven peers ranked by `min(sent, received)`. Shows portraits, usernames, both directions and the mutual score. |
| Your 2026, captured. | Farcaster, X and NFT previews, sharing and, when enabled, mint and coffee controls. “Here’s to 2027!” closes the recap. |

Previous and Next stay above the content. A progress strip and a page counter or numbered buttons track position. Keyboard arrows navigate outside editable controls. Changes focus the new heading. Changing accounts resets the chapter and cancels obsolete requests. Content chapters offer quick sharing and a View recap shortcut.

The calendar uses `data.days` from the outgoing query. Its two half-year grids share a single color scale. Mask days beyond the cutoff. Divide active days by the inclusive day count from January 1 to the cutoff and round to at most one decimal place. Drop “so far” at December 31. When there is no activity, show an empty state.

## Design and motion

Keep the Faralytics near-black `#0d0b12`, purple `#855dcd`, lavender and citron `#d6ff3f` palette, with a festive New Year treatment rather than a separate brand. Preserve the 5×5 arrow logo.

Web metric cards put the title at the top and the number horizontally centered. Cards with rankings use their full bottom edge for the progress bar, with rank on the left and **Top X%** on the right. The first two chapters have one lead card and three supporting figures. Narrow layouts move the lead above the supporting row. Keep inputs at least 16px to avoid iOS zoom.

`@number-flow/react` animates counts from zero when cards enter the viewport. The Top percentage starts at 100% and decreases to the result; the bar fills from zero to the percentile. Display one significant digit, e.g. **Top 0.01%**, rather than a long “99.99%” percentile. The meter also exposes accessible rank/percentage text.

Each card has a different deterministic firework scene/position. The final web animation is **a burst outward in all directions, followed by a slow fade**. It should feel like quiet background celebration, not zooming or continuous busy confetti:

- `YearReviewFireworks` uses SVG scenes and optional particle groups, with purple/lavender/citron pieces.
- Web cards request 8 pieces; hero, password screen and finale request 16.
- CSS uses a 13-second staggered cycle, peak opacity at 12%, faded out by 60%, then an idle interval.
- Pieces translate/rotate from a shared burst origin. Placement is deterministic, so server/client markup agrees.
- `prefers-reduced-motion` disables animation and leaves a static decoration.
- OG/NFT artwork uses the same scene variants **without animated particles**. PNGs remain static.
- Once a review loads, `yearReviewVisualSeed` derives a deterministic visual fingerprint from the FID, activity totals and words. The web, FC/X images and square NFT use it to vary firework scenes, locations, size and ray count. These are decorative signatures, not quantitative charts.

The rejected zoom-in/zoom-out treatment is not the intended effect.

## Metric definitions and query sources

[year-review-data.ts](packages/nextjs/lib/year-review-data.ts) assembles the review using parameterized SQL from [year-review-queries.ts](packages/nextjs/lib/year-review-queries.ts). Independent reads run concurrently. All renderers use `readYearReview`, which combines totals cached for **900 seconds** (`year-review-2026-v8`) with ratings cached separately for **300 seconds** (`year-review-top-casters-v1` and `year-review-follow-ranks-v1`). The HTTP data response is private/no-store despite these server-side caches.

| Data | Source and meaning |
| --- | --- |
| Outgoing activity | `snapchain.action_messages_by_fid FINAL`, grouped by UTC day. Count action types for casts/replies/recasts/likes. All captured action types contribute to active days and streaks; these are not cast-only streaks. Zero-fill the review period before summarizing. |
| Responses | Count captured positive replies, recasts and likes received in the review period on all content, including replies and older posts. Use `snapchain.received_actions FINAL`, exclude self and zero FIDs, and count by response time. A later unlike does not subtract a captured like. |
| Distinct people | Unique non-self accounts that sent one or more of those responses over the full period. |
| Most engaged post | Separate original-post highlight. Match canonical replies and reactions to original posts made in the review year. Both timestamps must be in the review period. Show the highest-scoring post, UTC publication time and up to 512 characters. The cast opens via SDK `viewCast` or URL fallback. |
| Follow figures | Read the four unique counterpart counts from `farcaster.unique_follow_counts_yearly` at the matching cutoff. Otherwise use `uniqExactIf` on the actor and recipient indexes. An account can appear in both follow and unfollow counts. |
| Channels | Group original casts from `snapchain.action_messages_by_fid FINAL` by `parent_url` for the same FID and UTC window. Resolve exact URL matches through the [Farcaster directory](https://api.farcaster.xyz/v2/all-channels), merge aliases by channel ID and rank before taking five. Count empty and unmatched parents separately. No reply ancestry inference. |
| Words | Shared `readWordCounts` query over captured text, using Farcaster epoch seconds and the review cutoff. Shared stopword/token rules, plural normalization and short-word filtering apply; exact GM/GN are explicitly retained and displayed uppercase. |
| Magnificent Seven | Shared `interactionEventsSql` combines outgoing reply/mention/reaction/follow actions, received actions and incoming mentions. Includes unlike/unrecast/unfollow actions as well as positive actions. Deduplicate `(peer, timestamp, hash, direction)`, exclude self/zero peers, filter to the year, rank by the smaller direction count and retain seven with a positive mutual score. A reply that also mentions its recipient counts once for that peer. |
| Coverage | `farcaster.dataset_status`, with an incomplete-history fallback if unavailable. |

The channel directory has a one-day in-memory cache per warm server instance, a shared in-flight fetch, a six-second timeout and a 16 MB response limit. An optional channel failure leaves the rest of the review usable. Avatar thumbnails are cached separately for 900 seconds.

## Rankings and ClickHouse snapshots

All seven chapters and all three artwork formats use the same server-side review data. Web cards show rank, Top percentage and a progress bar. The two social formats show three positions. The square NFT shows activity, responses, follows and the leading channel's posting rank when available. Zero scores and mismatched or missing ranking results omit the label.

- [005_top_casters.sql](db/clickhouse/005_top_casters.sql) supplies hourly `farcaster.top_casters_daily` rows. Sum by FID from January 1 through the last complete UTC day. For positive scores, order by descending score then ascending numeric FID, matching Top Casters. SQL slots 1–7 are original casts, replies sent, recasts sent, likes sent, replies received, recasts received and likes received. Slot 8 combines original casts and replies for Your words. Slot 9 shows mentions received on The Magnificent Seven, independently of the peer list and its mutual scores.
- [008_unique_follow_counts.sql](db/clickhouse/008_unique_follow_counts.sql) supplies slots 10–13 for distinct people followed, unfollowed, following the subject and unfollowing the subject. Refresh runs daily at 00:01 UTC. Use the exact year and cutoff. Older cutoffs and the window before refresh can still show figures without their ranks.
- For a position `r`, display `100 × r / N` as Top percentage, and fill the bar by `100 × (N − r) / max(N − 1, 1)`. The denominator `N` is the number of distinct accounts with any outgoing activity during the review period. Read the daily table in [004_year_review_ratings.sql](db/clickhouse/004_year_review_ratings.sql), supplemented by days beyond its last snapshot from `snapchain.action_messages FINAL`. This covers the daily 02:00 UTC refresh gap. The old eight-score and histogram snapshots have different response definitions and are no longer used by the recap.
- Active days and distinct responders use frequency tables cached per cutoff for one hour. Equal scores share the first position and the Top percentage includes all ties. Count unique responding FIDs over the full period. Summing daily distinct counts would double-count people.
- Each top channel shows the subject’s position among authors posting original casts in that channel. The query matches directory URLs by SHA-256 digest and checks the channel score before showing the position. No network-wide percentile is attached to channel ranks.
- The best rank from the first two chapters provides context when a later content chapter lacks its own eligible score. The finale omits this line.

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

The finale offers three labeled previews. The two social images come from `prepareYearReviewOg`. The NFT artwork comes from `prepareYearReviewSquare`. All use the same profile, daily cutoff, matched ratings and visual seed.

All three previews show a centered spinner above “Generating recap image…” until the image loads or a retry prompt appears. The spinner stays still when reduced motion is enabled.

- Farcaster (1200×800) and X (1200×600) highlight original casts, replies sent and likes received. Each matching snapshot adds a rank and Top percentage below the figure. Both include the word cloud and peer portraits where available. Farcaster also shows the most engaged post and its UTC publication time.
- The square NFT (1200×1200) includes the Activity heatmap with future dates masked, the active-day percentage and rank, eight ranked metrics, four ranked follow figures, channel highlights, words, top post and peer portraits when available. Other tools retain their existing formats.
- The two social images omit active days. The square NFT, share text and first chapter show the percentage of completed days. The NFT metadata retains the raw count.
- The canvas and artwork select the same first 40 words via `cloudCanvasWordLimit`. Positions can differ with browser and server font measurements.
- The footer timestamp is the UTC render time. The data cutoff is carried in the request and metadata.

`OnchainActions` uses snapshot `{ kind: "year-review", user: fid, end }` and the label **Mint full recap NFT**. The existing Base collection is reused; no new review contract is needed. Mint fee is **0.001 ETH** plus wallet network fees. Coffee is **2 USDC**, using native Farcaster send money where supported and the existing browser wallet path otherwise. Existing shared confirmation/confetti behavior applies.

Contract owner/fee and coffee recipient: `0x8D6230427a37986D25Fe4D5B3d0aaEF1b924fEd6`. See [README.md](README.md) for deployed collection and wallet/storage details.

`POST /api/nft/prepare` checks access, validates cutoff and account, rejects empty reviews and palette-compresses the square PNG. The raw-block limit is **256 KiB** and metadata is limited to **64,000 bytes**. The metadata includes year, profile, numeric traits, external review URL and `properties.yearReview` with daily counts, matched ratings and channel data. The finale and mint dialog reuse the same preparation promise so the preview and signed package agree. Failed preparations are retryable. Pending upload recovery retains its original package. Preparing a preview never charges a wallet or pins files. The existing publish flow stores the signed package on IPFS through Pinata.

Run `node scripts/preview-year-review-square.cjs 366713 37` against a local artwork preview on port 3100 with direct access to the review API. It calls the real preparation and social image routes, checks PNG dimensions and the NFT limit and writes samples under ignored `artifacts/year-review-visual-research/`. It excludes signed share paths from the data files.

## File map

| File | Responsibility |
| --- | --- |
| `packages/nextjs/app/year-in-review/page.tsx` | Access screen, hidden/public page and crawler metadata. |
| `packages/nextjs/components/YearReviewExplorer.tsx` | Lookup, navigation, NumberFlow/rank cards, post and controls. |
| `packages/nextjs/components/YearReviewChapters.tsx` | Daily chart, channels and people. |
| `packages/nextjs/components/YearReviewFinale.tsx` | Three previews and shared NFT preparation. |
| `packages/nextjs/components/YearReviewFireworks.tsx` | Deterministic scenes and optional burst particles. |
| `packages/nextjs/styles/year-review.css` | Responsive cards, pager, percentage meter, fireworks animation and reduced-motion rules. |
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

Install migrations 004, 005 and 008 on the writer. See [database operations](db/clickhouse/README.md) for the Top Casters and unique follow refreshes. The original 004 chain refreshes in dependency order.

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

Browser regression checks use the globally installed Playwright: narrow/mobile and desktop layouts; password unlock in normal and Farcaster iframe contexts; chapter navigation/focus; count/rating animations and reduced motion; missing/old-cutoff ranks; native/web share text; unauthenticated signed-link metadata and both PNG sizes; word cloud, top-post timestamp, final image preview and NFT preparation size. Do not perform real mint/tip transactions as a routine check.

Production deployment uses the existing ViniApp team/project and **local prebuilt** workflow:

```sh
vercel pull --yes --environment=production
yarn vercel:build
yarn vercel:deploy
```

Run from this repo root; project root is `packages/nextjs`, production is `https://faralytics.vercel.app`. Do not deploy source with `vercel --prod`. Keep `packages/nextjs/.env.local` untouched; Vercel settings and ignored `.vercel/` hold production configuration. Verify the domain manifest, cookie-free page and API access, generic and personalized embed launch URLs, both PNG sizes and legacy signed artwork dates after release.
