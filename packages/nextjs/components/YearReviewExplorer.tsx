"use client";

import { sdk } from "@farcaster/miniapp-sdk";
import { ReviewClock, ReviewResponses, ReviewConnections } from "~~/components/ReviewCharts";
import { ReviewCalendar, ReviewChannels, ReviewPeers } from "~~/components/YearReviewChapters";
import { YearReviewFinale } from "~~/components/YearReviewFinale";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { AccountSearch } from "~~/components/AccountSearch";
import { AppNavigation } from "~~/components/AppNavigation";
import { ReviewSky } from "~~/components/ReviewSky";
import { ReviewMotif } from "~~/components/ReviewMotif";
import { AvatarImage } from "~~/components/AvatarImage";
import { CopyToast } from "~~/components/CopyToast";
import { useMiniapp } from "~~/components/MiniappProvider";
import { NumberText } from "~~/components/NumberText";
import { ShareActions } from "~~/components/ShareActions";
import { WordCloudCanvas } from "~~/components/WordCloudTimeMachine";
import { YearReviewFireworks } from "~~/components/YearReviewFireworks";
import { PURPLES } from "~~/lib/activity";
import { LOGO_PIXELS } from "~~/lib/brand";
import type { ShareTarget } from "~~/lib/share-credit";
import {
  reviewRankLabel,
  bestReviewRating,
  hasReviewActivity,
  formatYearReviewPostTime,
  yearReviewComposerUrl,
  yearReviewPath,
  yearReviewSections,
  yearReviewShareText,
  yearReviewYear,
  yearReviewVisualSeed,
  type ReviewResult,
  type GlobalReviewPost,
  type ReviewUpdate,
} from "~~/lib/year-review";

const finaleTitle = `Your ${yearReviewYear}, captured.`;

function Loading({ children }: { children: string }) {
  return (
    <p className="review-loading" role="status">
      <span className="search-spinner" aria-hidden="true" />
      {children}
    </p>
  );
}

function GlobalPosts() {
  const [posts, setPosts] = useState<GlobalReviewPost[]>();
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/year-in-review?global=1", { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const body = await response.json();
        if (!controller.signal.aborted) setPosts(body.posts);
      })
      .catch(() => {
        if (!controller.signal.aborted) setPosts([]);
      });
    return () => controller.abort();
  }, []);
  if (!posts) return <Loading>Finding the year’s most engaged posts…</Loading>;
  if (!posts.length) return null;
  return (
    <section className="year-review-panel review-global" aria-labelledby="global-review-title">
      <h2 id="global-review-title">Most engaged posts of {yearReviewYear}</h2>
      <ol>
        {posts.map((post) => (
          <li key={post.hash}>
            <a href={post.url} target="_blank" rel="noreferrer">
              <span className="result-avatar" aria-hidden="true">
                <AvatarImage source={post.profile.pfp_url} size={40} />
              </span>
              <strong>{post.profile.username ? "@" + post.profile.username : "FID " + post.profile.fid}</strong>
              <span className="review-global-score">
                <NumberText>{post.interactions.toLocaleString("en-US")}</NumberText> interactions
              </span>
              <span className="review-global-text">{post.text || "View cast ↗"}</span>
              <small>
                {post.postedAt && formatYearReviewPostTime(post.postedAt)} ·{" "}
                <NumberText>{post.likes.toLocaleString("en-US")}</NumberText> likes ·{" "}
                <NumberText>{post.replies.toLocaleString("en-US")}</NumberText> replies ·{" "}
                <NumberText>{post.recasts.toLocaleString("en-US")}</NumberText> recasts
              </small>
            </a>
          </li>
        ))}
      </ol>
    </section>
  );
}

export function YearReviewExplorer({
  initialUser,
  globalPosts,
  previewOnly,
  draft: draftEdition,
}: {
  initialUser: string;
  globalPosts: boolean;
  previewOnly: boolean;
  draft: boolean;
}) {
  const { isMiniApp, fid } = useMiniapp();
  const [draft, setDraft] = useState(initialUser);
  const [request, setRequest] = useState({ user: initialUser });
  const [result, setResult] = useState<{
    request: typeof request;
    data?: ReviewResult;
    ready?: Set<ReviewUpdate["part"]>;
    complete?: boolean;
    error?: string;
  }>();
  const [page, setPage] = useState(0);
  const [backward, setBackward] = useState(false);
  const chapterHeading = useRef<HTMLHeadingElement>(null);
  const [copyCount, setCopyCount] = useState(0);
  const [shareError, setShareError] = useState("");
  const current = result?.request === request ? result : undefined;
  const data = current?.data;
  const ready = current?.ready;
  const visualSeed = data ? yearReviewVisualSeed(data) : 0;
  const busy = !!request.user && !current;
  const resolved = !!data && draft === request.user;

  useEffect(() => {
    if (!request.user) return;
    const controller = new AbortController();
    async function lookup() {
      try {
        const response = await fetch(`/api${yearReviewPath(request.user)}&stream=1`, {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(45000)]),
        });
        if (!response.ok) throw new Error((await response.json()).error || "Could not load this review.");
        if (!response.body) throw new Error("Could not load this review.");
        const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
        let buffer = "";
        let data: ReviewResult | undefined;
        const ready = new Set<ReviewUpdate["part"]>();
        while (!controller.signal.aborted) {
          const { value, done } = await reader.read();
          if (controller.signal.aborted) return;
          if (done) break;
          const lines = (buffer + value).split("\n");
          buffer = lines.pop() ?? "";
          for (const line of lines) {
            if (!line) continue;
            const update: ReviewUpdate | { part: "done" } | { part: "error" } = JSON.parse(line);
            if (update.part === "error") throw new Error("Could not load every part of the review.");
            if (update.part === "done" && data) {
              setResult({ request, data, ready, complete: true });
              return;
            }
            if (update.part === "done") break;
            if (update.part === "overview") {
              data = update.data;
              window.history.replaceState(null, "", yearReviewPath(data.profile.fid));
            } else if (data) data = { ...data, ...update.data };
            ready.add(update.part);
            setResult({ request, data, ready: new Set(ready) });
          }
        }
        throw new Error("The review was interrupted.");
      } catch (error) {
        if (!controller.signal.aborted)
          setResult((previous) => ({
            ...(previous?.request === request ? previous : {}),
            request,
            error: error instanceof Error ? error.message : "Could not load this review.",
          }));
      }
    }
    void lookup();
    return () => controller.abort();
  }, [request]);

  function apply(value: string) {
    const user = value.trim();
    setDraft(user);
    setBackward(false);
    setPage(0);
    setShareError("");
    setRequest({ user });
    window.history.replaceState(null, "", user ? yearReviewPath(user) : "/year-in-review");
  }

  async function share(target: ShareTarget) {
    if (!data) return;
    if (data.sharePath === null) {
      setShareError("The share preview is temporarily unavailable.");
      return;
    }
    setShareError("");
    const path = data.sharePath ?? yearReviewPath(data.profile.fid, String(Date.now()));
    const url = new URL(path, window.location.origin).href;
    if (target === "copy") {
      try {
        await navigator.clipboard.writeText(url);
        setCopyCount((count) => count + 1);
      } catch {
        setShareError(`Copy this link: ${url}`);
      }
      return;
    }
    const text = yearReviewShareText(data, target, isMiniApp ? (fid ?? undefined) : undefined);
    if (target === "farcaster" && isMiniApp) {
      try {
        await sdk.actions.composeCast({ text, embeds: [url] });
        return;
      } catch {
        /* Fall back to the web composer. */
      }
    }
    window.open(yearReviewComposerUrl(target, text, url), "_blank", "noopener,noreferrer");
  }

  const sections = data ? yearReviewSections(data) : [];
  const section = sections[page];
  const chapterTitles = [...sections.map(({ title }) => title), finaleTitle];
  const isFinale = page === sections.length;
  const hasActivity = !!data && hasReviewActivity(data);
  const best = data && bestReviewRating(data, data.ratings);
  const contextLabel =
    section?.kind === "words" ? "Casts and replies" : section?.kind === "people" ? "Mentions received" : undefined;
  const contextRank = contextLabel && data?.ratings?.[contextLabel];
  const contextValue =
    data && (section?.kind === "words" ? data.activity.casts + data.activity.replies : data.mentionsReceived);
  const start = useRef<{ x: number; y: number } | null>(null);
  const artwork = data
    ? (data.sharePath || yearReviewPath(data.profile.fid)).replace(
        "/year-in-review?",
        "/api/og/year-in-review/farcaster.png?",
      ) + `&end=${data.end}`
    : "";

  function goToChapter(index: number) {
    if (index < 0 || index >= chapterTitles.length || index === page) return;
    setBackward(index < page);
    setPage(index);
    requestAnimationFrame(() => {
      const heading = chapterHeading.current;
      heading?.focus({ preventScroll: true });
      const panel = heading?.closest(".year-review-panel");
      if (panel && panel.getBoundingClientRect().top < 0) panel.scrollIntoView();
    });
  }

  const pager = (
    <nav className="year-review-pager" aria-label="Recap pages">
      <button type="button" disabled={page === 0} onClick={() => goToChapter(page - 1)}>
        ‹ Previous
      </button>
      <span className="year-review-meta" aria-live="polite">
        {page + 1} / {chapterTitles.length}
      </span>
      <div>
        {chapterTitles.map((title, index) => (
          <button
            type="button"
            key={title}
            aria-current={index === page ? "page" : undefined}
            aria-label={title}
            onClick={() => goToChapter(index)}
            title={title}
          >
            {index + 1}
          </button>
        ))}
      </div>
      <button type="button" className="button-primary" disabled={isFinale} onClick={() => goToChapter(page + 1)}>
        Next ›
      </button>
    </nav>
  );

  const controls = (
    <>
      <ShareActions
        placement="below"
        disabled={!ready?.has("extras") || !ready.has("counts")}
        onShare={share}
        heading="Share recap"
      />
      {shareError && (
        <p role="status" className="notice">
          {shareError}
        </p>
      )}
    </>
  );
  return (
    <main
      className="year-review-page"
      data-loaded={!!data}
      onKeyDown={(event) => {
        if (
          !data ||
          event.altKey ||
          event.ctrlKey ||
          event.metaKey ||
          event.shiftKey ||
          (event.target as HTMLElement).closest("input,textarea,select,[role=dialog], [contenteditable]")
        )
          return;
        if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
          event.preventDefault();
          goToChapter(page + (event.key === "ArrowRight" ? 1 : -1));
        }
      }}
    >
      <div className="review-header">
        <header className="topbar">
          <Link className="wordmark" href="/">
            <span className="mark" aria-hidden="true">
              {LOGO_PIXELS.map(([x, y, level], index) => (
                <i key={index} style={{ gridColumn: x + 1, gridRow: y + 1, background: PURPLES[level] }} />
              ))}
            </span>
            faralytics<span className="wordmark-dot">.</span>
          </Link>
          {draftEdition && <span className="year-review-badge">Draft preview</span>}
        </header>
        <div className="review-intro">
          <section className="year-review-hero">
            {!data && (
              <>
                <ReviewSky kind="intro" seed={visualSeed} />
                <div className="year-review-fireworks">
                  <YearReviewFireworks seed={visualSeed} confetti={16} />
                </div>
                <p className="eyebrow">Farcaster · The New Year Edition</p>
              </>
            )}
            <h1>
              <span>{yearReviewYear}</span> in review
            </h1>
            {data && (
              <>
                <button
                  type="button"
                  className="review-info"
                  aria-label="About data coverage"
                  popoverTarget="review-coverage"
                >
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 20 20"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.7"
                    aria-hidden="true"
                  >
                    <circle cx="10" cy="10" r="8.5" />
                    <path d="M10 9v6M10 5v2" />
                  </svg>
                </button>
                <p id="review-coverage" popover="auto">
                  {data.coverage}
                </p>
              </>
            )}
          </section>
          <form
            className="search-form"
            onSubmit={(event) => {
              event.preventDefault();
              if (!busy && !resolved && draft.trim()) apply(draft);
            }}
          >
            <AccountSearch
              searchId="year-review-account"
              value={resolved && data.profile.username ? `@${data.profile.username}` : draft}
              onChange={setDraft}
              onSelect={apply}
              onReset={() => apply("")}
              onShowMe={isMiniApp && fid ? () => apply(fid) : undefined}
              profile={resolved ? data.profile : undefined}
              resolved={resolved}
              busy={busy}
            />
          </form>
        </div>
      </div>
      <AppNavigation fids={data ? [data.profile.fid] : []} />
      {globalPosts && !request.user && <GlobalPosts />}
      {busy && (
        <p role="status" className="notice">
          <span className="search-spinner" aria-hidden="true" /> Counting captured activity…
        </p>
      )}
      {current?.error && (
        <p role="alert" className="error-box">
          {current.error}{" "}
          <button type="button" onClick={() => apply(request.user)}>
            Retry
          </button>
        </p>
      )}
      {data && (
        <section
          className={isFinale ? "year-review-panel year-review-finale" : "year-review-panel"}
          data-chapter={section?.kind ?? "finale"}
          data-backward={backward}
          aria-labelledby="year-review-section"
        >
          <ReviewSky
            key={`sky-${page}`}
            kind={section?.kind ?? "finale"}
            seed={Number(data.profile.fid.slice(-7)) + page}
          />
          <div className="year-review-progress" aria-hidden="true">
            {chapterTitles.map((title, index) => (
              <span key={title} data-state={index === page ? "current" : index < page ? "past" : "future"} />
            ))}
          </div>
          {isFinale && (
            <div className="year-review-finale-fireworks" aria-hidden="true">
              <YearReviewFireworks seed={visualSeed} variant={6} confetti={16} />
            </div>
          )}
          <div
            className="review-scene"
            key={page}
            onTouchStart={(event) => {
              const touch = event.touches[0];
              start.current =
                event.touches.length === 1 &&
                !(event.target as HTMLElement).closest("a,button:not(.recap-year button),input,[role=dialog]")
                  ? { x: touch.clientX, y: touch.clientY }
                  : null;
            }}
            onTouchEnd={(event) => {
              const touch = event.changedTouches[0],
                origin = start.current;
              start.current = null;
              if (!origin || !touch || window.getSelection()?.toString()) return;
              const dx = touch.clientX - origin.x,
                dy = touch.clientY - origin.y;
              if (Math.abs(dx) > 60 && Math.abs(dx) > 2 * Math.abs(dy)) goToChapter(page + (dx < 0 ? 1 : -1));
            }}
          >
            <div
              className="review-body"
              onClick={(event) => {
                const badge = (event.target as HTMLElement).closest(".year-review-rating,.review-inline-rank");
                if (badge && !badge.closest("a")) document.getElementById("rank-detail")?.showPopover();
              }}
            >
              <div popover="auto" id="rank-detail" className="rank-detail">
                Ranks compare the same metric among accounts active on Farcaster in 2026. Lower ranks are better.
              </div>
              <h2 id="year-review-section" ref={chapterHeading} tabIndex={-1}>
                {chapterTitles[page]}
                {section && <ReviewMotif kind={section.kind} />}
              </h2>
              {contextRank && contextValue && (
                <p className="review-context">
                  <span>
                    {contextLabel} · <NumberText>{contextValue.toLocaleString("en-US")}</NumberText>
                  </span>
                  <strong>{reviewRankLabel(contextRank)}</strong>
                </p>
              )}
              {section?.description && <p className="review-explainer">{section.description}</p>}
              {(section?.kind === "responses" || section?.kind === "connections") && !ready?.has("counts") ? (
                !current?.error && <Loading>Counting interactions…</Loading>
              ) : (section?.kind === "words" || section?.kind === "people") && !ready?.has("extras") ? (
                !current?.error && <Loading>Loading this chapter…</Loading>
              ) : section?.kind === "channels" ? (
                ready?.has("channels") ? (
                  <ReviewChannels channels={data.channels} channelRanks={data.channelRanks} />
                ) : (
                  !current?.error && <Loading>Finding your channels…</Loading>
                )
              ) : section?.kind === "words" ? (
                section.stats.length ? (
                  <div className="year-review-cloud">
                    <WordCloudCanvas words={section.stats} recap />
                    <ol>
                      {section.stats.slice(0, 3).map(([word, count]) => (
                        <li key={word}>
                          {word} <NumberText>{count.toLocaleString("en-US")}</NumberText>
                        </li>
                      ))}
                    </ol>
                  </div>
                ) : (
                  <p className="timeline-empty">No matching words this year.</p>
                )
              ) : section?.people ? (
                <ReviewPeers mutual={section.people} />
              ) : section?.kind === "connections" ? (
                <ReviewConnections data={data} stats={section.stats} />
              ) : section?.kind === "responses" ? (
                <ReviewResponses data={data} />
              ) : section?.kind === "outgoing" ? (
                <ReviewClock data={data} />
              ) : section?.kind === "activity" ? (
                <ReviewCalendar data={data} />
              ) : null}
              {section &&
                section.kind !== "words" &&
                section.kind !== "activity" &&
                section.stats.some(([label]) => data.ratings?.[label]) && (
                  <p className="review-cohort">Ranked among accounts active on Farcaster in 2026.</p>
                )}
              {section?.kind === "responses" && ready?.has("counts") && !ready.has("post") && !current?.error && (
                <Loading>Finding your most engaged post…</Loading>
              )}
              {section?.post && (
                <aside className="year-review-top-post" aria-labelledby="year-review-top-post">
                  <div className="year-review-top-post-heading">
                    <div>
                      <h3 id="year-review-top-post">Most engaged post</h3>
                      {section.post.postedAt && (
                        <time dateTime={section.post.postedAt}>
                          Posted {formatYearReviewPostTime(section.post.postedAt)}
                        </time>
                      )}
                    </div>
                    <p>
                      <NumberText>{section.post.interactions.toLocaleString("en-US")}</NumberText>{" "}
                      {section.post.interactions === 1 ? "interaction" : "interactions"}
                    </p>
                  </div>
                  <div className="review-author">
                    <span className="result-avatar" aria-hidden="true">
                      {(data.profile.username ?? "FC").slice(0, 2).toUpperCase()}
                      <AvatarImage source={data.profile.pfp_url} size={36} />
                    </span>
                    {data.profile.username ? `@${data.profile.username}` : `FID ${data.profile.fid}`}
                  </div>
                  {section.post.text && <blockquote>{section.post.text}</blockquote>}
                  <a
                    href={section.post.url}
                    aria-label="View post on Farcaster"
                    target="_blank"
                    rel="noreferrer"
                    onClick={(event) => {
                      if (!isMiniApp || !section.post) return;
                      event.preventDefault();
                      const { hash, url } = section.post;
                      void sdk.actions
                        .viewCast({ hash })
                        .catch(() => sdk.actions.openUrl(url))
                        .catch(() => {});
                    }}
                  >
                    <span>View post on Farcaster</span>
                    <svg
                      aria-hidden="true"
                      width="16"
                      height="16"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M14 4h6v6M20 4 10 14M10 5H5a1 1 0 0 0-1 1v13a1 1 0 0 0 1 1h13a1 1 0 0 0 1-1v-5" />
                    </svg>
                  </a>
                </aside>
              )}
              {best &&
                ready?.has("responders") &&
                (section?.kind !== "channels" || ready.has("channels")) &&
                ((contextLabel && !contextRank) ||
                  (section?.kind === "channels" && !Object.keys(data.channelRanks ?? {}).length) ||
                  (section?.kind === "connections" && !section.stats.some(([label]) => data.ratings?.[label]))) && (
                  <p className="review-best">
                    {best.label} · <strong>{reviewRankLabel(best)}</strong>
                  </p>
                )}
              {isFinale &&
                (!current?.complete ? (
                  <>
                    {controls}
                    {!current?.error && <Loading>Finishing your recap…</Loading>}
                  </>
                ) : (
                  <YearReviewFinale data={data} artwork={artwork} previewOnly={previewOnly} hasActivity={hasActivity}>
                    {controls}
                  </YearReviewFinale>
                ))}
            </div>
          </div>
          {pager}
        </section>
      )}
      <CopyToast count={copyCount} />
    </main>
  );
}
