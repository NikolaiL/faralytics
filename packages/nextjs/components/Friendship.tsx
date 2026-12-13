"use client";

import { sdk } from "@farcaster/miniapp-sdk";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useLookupLog } from "~~/hooks/useLookupLog";
import { validFid, PURPLES, type Profile } from "~~/lib/activity";
import { LOGO_PIXELS } from "~~/lib/brand";
import { friendshipLabels, friendshipPeriods, type FriendshipPage } from "~~/lib/friendship";
import { interactionSelection } from "~~/lib/interaction-ranking";
import { EmbeddedInteractionRanking } from "./InteractionExplorer";
import { AccountSearch } from "./AccountSearch";
import { AddMiniappButton } from "./AddMiniappButton";
import { AppNavigation } from "./AppNavigation";
import { useMiniapp } from "./MiniappProvider";
import { NumberText } from "./NumberText";
import { TimelineTime } from "./TimelineTime";
import { ShareActions } from "./ShareActions";
import { ChartImages } from "./ChartImages";
import { CopyToast } from "./CopyToast";
import { formatShareText, shareCredit, type ShareTarget } from "~~/lib/share-credit";

const OnchainActions = dynamic(() => import("./OnchainActions"), { ssr: false });

const name = (profile: Profile) => (profile.username ? `@${profile.username}` : `FID ${profile.fid}`);

function FriendshipResults({
  first,
  second,
  ts,
  onShare,
}: {
  first: string;
  second: string;
  ts: string;
  onShare: (target: ShareTarget) => void;
}) {
  const { isMiniApp } = useMiniapp();
  const [data, setData] = useState<FriendshipPage | null>(null);
  const [request, setRequest] = useState({ before: "" });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [now, setNow] = useState(() => Date.now());
  useLookupLog(
    data
      ? {
          tool: "friendship",
          fids: [first, second],
          period: "all",
          end: new Date(Number(ts) || now).toISOString().slice(0, 10),
        }
      : null,
  );

  useEffect(() => {
    const timer = setInterval(() => {
      if (!document.hidden) setNow(Date.now());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ first, second });
    if (ts) params.set("ts", ts);
    if (request.before) params.set("before", request.before);
    async function load() {
      try {
        const response = await fetch(`/api/friendship?${params}`, {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(25000)]),
        });
        const page = (await response.json()) as FriendshipPage & { error?: string };
        if (!response.ok) throw new Error(page.error || "Could not load friendship activity.");
        if (controller.signal.aborted) return;
        setData((previous) =>
          previous && request.before
            ? { ...previous, events: [...previous.events, ...page.events], nextCursor: page.nextCursor }
            : page,
        );
      } catch (cause) {
        if (!controller.signal.aborted) {
          setError(cause instanceof Error ? cause.message : "Could not load friendship activity.");
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [first, second, ts, request]);

  function loadPage(before: string) {
    setError("");
    setLoading(true);
    setRequest({ before });
  }

  return (
    <>
      <div className="pair-layout">
        {data && (
          <details className="pair-overview">
            <summary>
              <strong>
                {Object.values(data.counts)
                  .reduce((sum, c) => sum + c.all, 0)
                  .toLocaleString("en-US")}
              </strong>{" "}
              interactions ·{" "}
              <strong>
                {Object.values(data.counts)
                  .reduce((sum, c) => sum + c.days30, 0)
                  .toLocaleString("en-US")}
              </strong>{" "}
              in the last 30 days
            </summary>{" "}
            <section className="friendship-summary" aria-labelledby="friendship-stats">
              <h2 id="friendship-stats">Interaction Stats</h2>
              <div className="friendship-stats">
                {friendshipPeriods.map(([period, label]) => {
                  const [a, b] = data.profiles.map((profile) => data.counts[profile.fid]?.[period] ?? 0);
                  return (
                    <div className="chart-card" key={period}>
                      <span>
                        <NumberText>{label}</NumberText>
                      </span>
                      <strong aria-label={`${a + b} total interactions`}>{(a + b).toLocaleString("en-US")}</strong>
                      <div className="friendship-split">
                        <b title={name(data.profiles[0])}>
                          <span className="sr-only">{name(data.profiles[0])} </span>
                          {a.toLocaleString("en-US")}
                        </b>
                        <span aria-hidden="true">+</span>
                        <b title={name(data.profiles[1])}>
                          <span className="sr-only">{name(data.profiles[1])} </span>
                          {b.toLocaleString("en-US")}
                        </b>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          </details>
        )}
        <section className="timeline-feed" aria-label="Friendship timeline" aria-busy={loading}>
          {error && (
            <div className="timeline-error" role="alert">
              <span>{error}</span>
              <button type="button" onClick={() => loadPage(request.before)}>
                Retry
              </button>
            </div>
          )}
          {!data && loading && (
            <div className="timeline-loading" role="status">
              <span className="search-spinner" />
              Loading interactions…
            </div>
          )}
          {data && !data.events.length && (
            <div className="timeline-empty">
              <h2>No captured interactions</h2>
            </div>
          )}
          {data && (
            <ol className="friendship-events" data-testid="friendship-events">
              {data.events.map((event) => {
                const [a, b] = data.profiles;
                const left = event.actor === a.fid;
                const [actor, target] = left ? [a, b] : [b, a];
                const date = new Date(event.ts * 1000);
                const castUrl = /^0x[0-9a-f]{40}$/i.test(event.castHash)
                  ? `https://farcaster.xyz/~/conversations/${event.castHash}`
                  : undefined;
                const CastLink = castUrl ? "a" : "span";
                const castLinkProps = castUrl
                  ? {
                      href: castUrl,
                      target: "_blank",
                      rel: "noreferrer",
                      onClick: (click: React.MouseEvent) => {
                        if (!isMiniApp) return;
                        click.preventDefault();
                        void sdk.actions
                          .viewCast({ hash: event.castHash })
                          .catch(() => sdk.actions.openUrl(castUrl))
                          .catch(() => {});
                      },
                    }
                  : {};
                return (
                  <li
                    className={`friendship-event ${left ? "is-left" : "is-right"} is-${event.action}`}
                    key={`${event.ts}:${event.hash}`}
                  >
                    <div className="friendship-bubble">
                      <span className="sr-only">{name(actor)} </span>
                      <CastLink className="timeline-verb" {...castLinkProps}>
                        {friendshipLabels[event.action]}
                      </CastLink>
                      <span className="sr-only"> {name(target)}</span>
                      <TimelineTime timestamp={date.toISOString()} now={now} />
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
          {data?.nextCursor && (
            <div className="timeline-more">
              <button type="button" disabled={loading} onClick={() => loadPage(data.nextCursor!)}>
                {loading ? "Loading…" : "Load older"}
              </button>
            </div>
          )}
        </section>
      </div>
      {data && (
        <>
          <ShareActions placement="below" heading="a friendship worth sharing:" disabled={false} onShare={onShare} />
          <OnchainActions snapshot={{ kind: "friendship", first, second, ts: ts || undefined }} />
          <ChartImages
            basePath="/api/og/friendship"
            params={new URLSearchParams({ first, second, ...(ts ? { ts } : {}) }).toString()}
            filename="faralytics-friendship"
            label="Preview share image"
            previewOnly
          />
        </>
      )}
      <p className="timeline-note">Counts reflect captured interactions. Historical coverage may be incomplete.</p>
    </>
  );
}

function useSelectedProfile(input: string, attempt: number) {
  const [result, setResult] = useState<{ input: string; profile?: Profile; error?: string }>();
  useEffect(() => {
    if (!input) return;
    const controller = new AbortController();
    async function lookup() {
      try {
        const response = await fetch(`/api/search?${new URLSearchParams({ q: input, exact: "1" })}`, {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]),
        });
        const body = await response.json();
        if (!response.ok) throw new Error(body.error || "Could not look up this account.");
        if (!controller.signal.aborted) setResult({ input, profile: body[0] });
      } catch (error) {
        if (!controller.signal.aborted) {
          setResult({ input, error: error instanceof Error ? error.message : "Could not look up this account." });
        }
      }
    }
    void lookup();
    return () => controller.abort();
  }, [input, attempt]);
  return result?.input === input ? result : undefined;
}

export function Friendship({
  initialPeriod,
  initialMetric,
  initialFirst,
  initialSecond,
  initialTs,
}: {
  initialPeriod?: unknown;
  initialMetric?: unknown;
  initialFirst: string;
  initialSecond: string;
  initialTs: string;
}) {
  const { isMiniApp, fid } = useMiniapp();
  const [ts, setTs] = useState(initialTs);
  const [shareError, setShareError] = useState("");
  const [copyCount, setCopyCount] = useState(0);
  const [meaningful, setMeaningful] = useState(false);
  const [selected, setSelected] = useState({ first: initialFirst, second: initialSecond });
  const [draft, setDraft] = useState(selected);
  const [attempt, setAttempt] = useState({ first: 0, second: 0 });
  const [rankingFilters, setRankingFilters] = useState(() => interactionSelection(initialPeriod, initialMetric));
  const [rankingShareSlot, setRankingShareSlot] = useState<HTMLDivElement | null>(null);
  const first = useSelectedProfile(selected.first, attempt.first);
  const second = useSelectedProfile(selected.second, attempt.second);
  const firstId = first?.profile?.fid || (validFid(selected.first) ? selected.first : "");
  const secondId = second?.profile?.fid || (validFid(selected.second) ? selected.second : "");
  function changeRanking(next: typeof rankingFilters) {
    setRankingFilters(next);
    const url = new URL(window.location.href);
    url.searchParams.set("period", next.period);
    url.searchParams.set("metric", next.metric);
    window.history.replaceState(null, "", url);
  }
  async function share(target: ShareTarget) {
    if (!first?.profile || !second?.profile || first.profile.fid === second.profile.fid) return;
    setShareError("");
    const params = new URLSearchParams({
      first: first.profile.fid,
      second: second.profile.fid,
      ts: ts || Date.now().toString(),
    });
    const url = new URL(`/friendship?${params}`, process.env.NEXT_PUBLIC_URL || window.location.origin).toString();
    if (target === "copy") {
      try {
        await navigator.clipboard.writeText(url);
        setCopyCount((count) => count + 1);
      } catch {
        setShareError(`Copy this link: ${url}`);
      }
      return;
    }
    const text = formatShareText(
      `Explore the Farcaster friendship between ${[first.profile, second.profile].map(name).join(" and ")}.\n\nHow about you?\n\n${shareCredit(target)}`,
      target,
    );
    if (target === "farcaster" && isMiniApp) {
      try {
        await sdk.actions.composeCast({ text, embeds: [url] });
        return;
      } catch {
        /* Fall back to the web composer if the host bridge fails. */
      }
    }
    const compose = new URL(target === "x" ? "https://x.com/intent/post" : "https://farcaster.xyz/~/compose");
    compose.searchParams.set("text", text);
    compose.searchParams.set(target === "x" ? "url" : "embeds[]", url);
    window.open(compose.toString(), "_blank", "noopener,noreferrer");
  }

  function apply(field: "first" | "second", value: string) {
    const next = { ...selected, [field]: value.trim() };
    setDraft((previous) => ({ ...previous, [field]: next[field] }));
    setSelected(next);
    setTs("");
    if (next[field] === selected[field]) {
      setAttempt((previous) => ({ ...previous, [field]: previous[field] + 1 }));
    }
    setMeaningful(true);
    const params = new URLSearchParams();
    params.set("period", rankingFilters.period);
    params.set("metric", rankingFilters.metric);
    if (next.first) params.set("first", next.first);
    if (next.second) params.set("second", next.second);
    window.history.replaceState(null, "", `/friendship${params.size ? `?${params}` : ""}`);
  }
  return (
    <main className="friendship-page">
      <CopyToast count={copyCount} />
      <header className="topbar">
        <Link className="wordmark" href="/">
          <span className="mark" aria-hidden="true">
            {LOGO_PIXELS.map(([x, y, level], i) => (
              <i key={i} style={{ gridColumn: x + 1, gridRow: y + 1, background: PURPLES[level] }} />
            ))}
          </span>
          faralytics<span className="wordmark-dot">.</span>
        </Link>
        {(firstId && !selected.second) || (secondId && !selected.first) ? (
          <div ref={setRankingShareSlot} style={{ display: "contents" }} />
        ) : (
          <ShareActions
            placement="header"
            heading="a friendship worth sharing:"
            disabled={!first?.profile || !second?.profile || first.profile.fid === second.profile.fid}
            onShare={share}
          />
        )}
      </header>
      {shareError && (
        <p className="notice" role="status">
          {shareError}
        </p>
      )}
      <AppNavigation active="friendship" fids={[firstId, secondId].filter(Boolean)} />
      <section className="timeline-intro">
        <span className="eyebrow">Farcaster analytics</span>
        <h1>
          Friendship<span>.</span>
        </h1>
        <p>Enter one account for rankings or two for a timeline.</p>
      </section>
      <div className="friendship-timeline-header">
        {(["first", "second"] as const).map((field, index) => {
          const label = `Account ${index + 1}`;
          const searchId = `friendship-${field}`;
          const lookup = field === "first" ? first : second;
          const other = field === "first" ? "second" : "first";
          const otherProfile = field === "first" ? second?.profile : first?.profile;
          const canSelectMe = isMiniApp && fid && selected[other] !== fid && otherProfile?.fid !== fid;
          const committed = !!selected[field] && draft[field] === selected[field];
          const profile = committed ? lookup?.profile : undefined;
          const value = profile?.username ? name(profile) : draft[field];
          return (
            <form
              key={field}
              className={`search-form friendship-account-${field}`}
              aria-label={label}
              onSubmit={(event) => {
                event.preventDefault();
                if (!profile && draft[field].trim()) apply(field, draft[field]);
              }}
            >
              <AccountSearch
                searchId={searchId}
                label={`${label} username or FID`}
                placeholder={label}
                value={value}
                busy={committed && !lookup}
                resolved={!!profile}
                profile={profile}
                onChange={(value) => setDraft((previous) => ({ ...previous, [field]: value }))}
                onSelect={(value) => apply(field, value)}
                onReset={() => apply(field, "")}
                onShowMe={canSelectMe ? () => apply(field, fid) : undefined}
              />
              {committed && lookup?.error && (
                <p className="timeline-note" role="alert">
                  {lookup.error}
                </p>
              )}
            </form>
          );
        })}
      </div>
      {firstId && secondId ? (
        <FriendshipResults
          key={JSON.stringify([firstId, secondId, ts])}
          first={firstId}
          second={secondId}
          ts={ts}
          onShare={share}
        />
      ) : firstId && !selected.second ? (
        <EmbeddedInteractionRanking
          key={`first:${firstId}`}
          user={firstId}
          side="first"
          shareSlot={rankingShareSlot}
          selection={rankingFilters}
          onSelectionChange={changeRanking}
          onSelect={(fid) => apply("second", fid)}
        />
      ) : secondId && !selected.first ? (
        <EmbeddedInteractionRanking
          key={`second:${secondId}`}
          user={secondId}
          side="second"
          shareSlot={rankingShareSlot}
          selection={rankingFilters}
          onSelectionChange={changeRanking}
          onSelect={(fid) => apply("first", fid)}
        />
      ) : (
        <button className="audit-action example" onClick={() => apply("first", "366713")}>
          Explore example rankings ↗
        </button>
      )}
      <footer>
        <AddMiniappButton meaningfulInteraction={meaningful} />
        <a href="https://viniapp.xyz" target="_blank" rel="noreferrer">
          created with <b>viniapp</b> ↗
        </a>
      </footer>
    </main>
  );
}
