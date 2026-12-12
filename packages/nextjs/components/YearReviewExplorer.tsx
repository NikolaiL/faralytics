"use client";

import { sdk } from "@farcaster/miniapp-sdk";
import NumberFlow from "@number-flow/react";
import { ReviewCalendar, ReviewChannels, ReviewPeers } from "~~/components/YearReviewChapters";
import { YearReviewFinale } from "~~/components/YearReviewFinale";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { AccountSearch } from "~~/components/AccountSearch";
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
  topPercentFormat,
  formatYearReviewPostTime,
  yearReviewComposerUrl,
  yearReviewPath,
  yearReviewSections,
  yearReviewShareText,
  yearReviewYear,
  yearReviewVisualSeed,
  type YearReview,
  type YearReviewRating,
} from "~~/lib/year-review";

const finaleTitle = `Your ${yearReviewYear}, captured.`;
const formatTopPercent = new Intl.NumberFormat("en-US", topPercentFormat);

function ReviewStat({
  label,
  value,
  variant,
  rating,
  seed,
}: {
  label: string;
  value: number;
  variant: number;
  rating?: YearReviewRating;
  seed: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [entered, setEntered] = useState(false);

  useEffect(() => {
    const card = ref.current;
    if (!card) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || !window.IntersectionObserver) {
      setEntered(true);
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        setEntered(true);
        observer.disconnect();
      },
      { threshold: 0.1 },
    );
    observer.observe(card);
    return () => observer.disconnect();
  }, []);

  const topShare = rating ? rating.topPercent / 100 : 1;
  const rank = rating?.rank.toLocaleString("en-US");

  return (
    <div
      ref={ref}
      style={{ "--digit-limit": 128 / value.toLocaleString("en-US").length + "cqw" } as React.CSSProperties}
    >
      <dt>
        <span className="year-review-stat-fireworks" aria-hidden="true">
          <YearReviewFireworks seed={seed} variant={variant} confetti={8} />
        </span>
        {label}
      </dt>
      <dd className="year-review-stat-value">
        <NumberFlow className="numeric-value" value={entered ? value : 0} locales="en-US" />
      </dd>
      {rating && (
        <dd className="year-review-rating">
          <div
            className="year-review-percentile"
            role="meter"
            aria-label={`${label} percentile`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={rating.percentile}
            aria-valuetext={`Rank ${rank}, top ${formatTopPercent.format(topShare)} of active accounts`}
          >
            <span
              className="year-review-percentile-fill"
              aria-hidden="true"
              style={{ transform: `scaleX(${entered ? rating.percentile / 100 : 0})` }}
            />
            <span>#{rank}</span>
            <NumberFlow
              className="year-review-percentile-value"
              value={entered ? topShare : 1}
              format={topPercentFormat}
              locales="en-US"
              prefix="Top "
              trend={-1}
            />
          </div>
        </dd>
      )}
    </div>
  );
}

export function YearReviewExplorer({
  initialUser,
  previewOnly,
  draft: draftEdition,
}: {
  initialUser: string;
  previewOnly: boolean;
  draft: boolean;
}) {
  const { isMiniApp, fid } = useMiniapp();
  const [draft, setDraft] = useState(initialUser);
  const [request, setRequest] = useState({ user: initialUser });
  const [result, setResult] = useState<{
    request: typeof request;
    data?: YearReview & { sharePath?: string | null };
    error?: string;
  }>();
  const [page, setPage] = useState(0);
  const chapterHeading = useRef<HTMLHeadingElement>(null);
  const [copyCount, setCopyCount] = useState(0);
  const [shareError, setShareError] = useState("");
  const current = result?.request === request ? result : undefined;
  const data = current?.data;
  const visualSeed = data ? yearReviewVisualSeed(data) : 0;
  const busy = !!request.user && !current;
  const resolved = !!data && draft === request.user;

  useEffect(() => {
    if (!request.user) return;
    const controller = new AbortController();
    async function lookup() {
      try {
        const response = await fetch(`/api${yearReviewPath(request.user)}`, {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(45000)]),
        });
        const body = await response.json();
        if (!response.ok) throw new Error(body.error || "Could not load this review.");
        if (!controller.signal.aborted) {
          setResult({ request, data: body });
          window.history.replaceState(null, "", yearReviewPath(body.profile.fid));
        }
      } catch (error) {
        if (!controller.signal.aborted)
          setResult({ request, error: error instanceof Error ? error.message : "Could not load this review." });
      }
    }
    void lookup();
    return () => controller.abort();
  }, [request]);

  function apply(value: string) {
    const user = value.trim();
    setDraft(user);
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
    setPage(index);
    requestAnimationFrame(() => {
      const heading = chapterHeading.current;
      heading?.focus({ preventScroll: true });
      const panel = heading?.closest("section");
      if (panel && panel.getBoundingClientRect().top < 0) panel.scrollIntoView();
    });
  }

  const pager = (
    <nav className="year-review-pager" aria-label="Recap pages">
      <button type="button" disabled={page === 0} onClick={() => goToChapter(page - 1)}>
        ‹ Previous
      </button>
      <span className="year-review-meta">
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
      <ShareActions placement={isFinale ? "below" : "header"} disabled={false} onShare={share} heading="Share recap" />
      {shareError && (
        <p role="status" className="notice">
          {shareError}
        </p>
      )}
    </>
  );
  function metric([label, value]: [string, number], index: number) {
    return (
      <ReviewStat
        key={label}
        label={label}
        value={value}
        variant={1 + index + page * 2}
        rating={data?.ratings?.[label]}
        seed={visualSeed}
      />
    );
  }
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
              <div className="year-review-fireworks">
                <YearReviewFireworks seed={visualSeed} confetti={16} />
              </div>
              <p className="eyebrow">Farcaster · The New Year Edition</p>
            </>
          )}
          <h1>
            <span>{yearReviewYear}</span> in review
          </h1>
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
      {busy && (
        <p role="status" className="notice">
          <span className="search-spinner" aria-hidden="true" /> Counting captured activity…
        </p>
      )}
      {current?.error && (
        <p role="alert" className="error-box">
          {current.error}
        </p>
      )}
      {data && (
        <section
          className={isFinale ? "year-review-panel year-review-finale" : "year-review-panel"}
          aria-labelledby="year-review-section"
        >
          <div className="year-review-progress" aria-hidden="true">
            {chapterTitles.map((title, index) => (
              <span key={title} data-state={index === page ? "current" : index < page ? "past" : "future"} />
            ))}
          </div>
          {pager}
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
                event.touches.length === 1 && !(event.target as HTMLElement).closest("a,button,input,[role=dialog]")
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
            <h2 id="year-review-section" ref={chapterHeading} tabIndex={-1}>
              {chapterTitles[page]}
            </h2>
            {contextRank && contextValue && (
              <p className="review-context">
                <span>
                  {contextLabel} · <NumberText>{contextValue.toLocaleString("en-US")}</NumberText>
                </span>
                <strong>{reviewRankLabel(contextRank)}</strong>
              </p>
            )}
            {section?.description && <p>{section.description}</p>}
            {section?.kind === "channels" ? (
              <ReviewChannels channels={data.channels} channelRanks={data.channelRanks} />
            ) : section?.kind === "words" ? (
              section.stats.length ? (
                <div className="year-review-cloud">
                  <WordCloudCanvas words={section.stats} />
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
              <div className="review-connections">
                {["From you", "To you"].map((direction, i) => (
                  <div key={direction}>
                    <h3>{direction}</h3>
                    <dl className="year-review-stats">
                      {section.stats.slice(i * 2, i * 2 + 2).map((row, j) => metric(row, i * 2 + j))}
                    </dl>
                  </div>
                ))}
              </div>
            ) : section ? (
              <>
                <div className="review-highlights">
                  <dl className="year-review-stats review-lead">
                    {metric(section.stats[section.kind === "outgoing" ? 0 : 3], 0)}
                  </dl>
                  <dl className="year-review-stats review-support">
                    {(section.kind === "outgoing" ? section.stats.slice(1) : section.stats.slice(0, 3)).map((row, i) =>
                      metric(row, i + 1),
                    )}
                  </dl>
                </div>
                {section.kind === "outgoing" && <ReviewCalendar data={data} />}
              </>
            ) : null}
            {section && section.kind !== "words" && section.stats.some(([label]) => data.ratings?.[label]) && (
              <p className="review-cohort">Ranked among accounts active on Farcaster in 2026.</p>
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
                    <NumberText>{section.post.interactions.toLocaleString("en-US")}</NumberText> interactions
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
                  View post on Farcaster ↗
                </a>
              </aside>
            )}
            {best &&
              (isFinale ||
                (contextLabel && !contextRank) ||
                (section?.kind === "channels" && !Object.keys(data.channelRanks ?? {}).length) ||
                (section?.kind === "connections" && !section.stats.some(([label]) => data.ratings?.[label]))) && (
                <p className="review-best">
                  {best.label} · <strong>#{best.rank.toLocaleString("en-US")}</strong> · Top{" "}
                  {formatTopPercent.format(best.topPercent / 100)} of active accounts
                </p>
              )}
            {isFinale ? (
              <YearReviewFinale data={data} artwork={artwork} previewOnly={previewOnly} hasActivity={hasActivity}>
                {controls}
              </YearReviewFinale>
            ) : (
              <div className="review-share">
                {controls}
                <button type="button" onClick={() => goToChapter(sections.length)}>
                  View recap ↗
                </button>
              </div>
            )}
          </div>
        </section>
      )}
      {data && <p className="timeline-note">{data.coverage}</p>}
      <CopyToast count={copyCount} />
    </main>
  );
}
