"use client";
import { sdk } from "@farcaster/miniapp-sdk";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { AccountSearch } from "./AccountSearch";
import { AppNavigation } from "./AppNavigation";
import { CopyToast } from "./CopyToast";
import { useMiniapp } from "./MiniappProvider";
import { ShareActions } from "./ShareActions";
import { TopCasterList } from "./TopCasterList";
import { dateKey, PURPLES, validFid } from "~~/lib/activity";
import { LOGO_PIXELS } from "~~/lib/brand";
import {
  casterMetrics,
  casterPath,
  casterPeriods,
  casterYears,
  casterShareText,
  type CasterMetric,
  type CasterPeriod,
  type CasterSelection,
  type TopCasters,
} from "~~/lib/top-casters";
import type { ShareTarget } from "~~/lib/share-credit";

const OnchainActions = dynamic(() => import("./OnchainActions"), {
  ssr: false,
  loading: () => (
    <div className="payment-overlay">
      <p className="notice" role="status">
        Loading NFT mint…
      </p>
    </div>
  ),
});

export function TopCastersExplorer({
  selection: initial,
  initialData,
  initialError,
}: {
  selection: CasterSelection;
  initialData?: TopCasters;
  initialError?: string;
}) {
  const { fid, isMiniApp, ready } = useMiniapp();
  const [selection, setSelection] = useState(initial);
  const [selectedUser, setSelectedUser] = useState<string | null>(initial.user ?? null);
  const [draft, setDraft] = useState(initial.user || "");
  const [lookupBusy, setLookupBusy] = useState(false);
  const [lookupError, setLookupError] = useState("");
  const lookupAbort = useRef<AbortController | null>(null);
  const [result, setResult] = useState<{ key: string; data?: TopCasters; error?: string }>({
    key: JSON.stringify(initial),
    data: initialData,
    error: initialError,
  });
  const [retry, setRetry] = useState(0);
  const [copyCount, setCopyCount] = useState(0);
  const [shareError, setShareError] = useState("");
  const [sharing, setSharing] = useState(false);
  const shareGuard = useRef(false);
  const [mintRequest, setMintRequest] = useState<{
    selection: CasterSelection & { metric: CasterMetric };
    id: number;
  } | null>(null);
  const scrolledToMetric = useRef(false);
  const hydratedKey = useRef(initialData ? JSON.stringify(initial) : "");
  const user = selectedUser === null ? (ready ? fid : undefined) : selectedUser || undefined;
  const current = { ...selection, user };
  const key = JSON.stringify(current);
  const data = result.key === key ? result.data : undefined;
  const error = result.key === key ? result.error : undefined;
  const busy = !data && !error;
  const profile = data?.profiles.find((profile) => profile.fid === user);
  const resolved = !!profile && (selectedUser === null || draft === user);

  useEffect(() => () => lookupAbort.current?.abort(), []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.has("end")) {
      params.delete("end");
      window.history.replaceState(null, "", `/top-casters?${params}`);
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refreshDay = () => {
      const now = new Date();
      const end = dateKey(now);
      setSelection((previous) => (previous.end === end ? previous : { ...previous, end }));
      clearTimeout(timer);
      timer = setTimeout(refreshDay, Date.parse(`${end}T00:00:00Z`) + 86_400_000 - now.getTime() + 50);
    };
    refreshDay();
    window.addEventListener("focus", refreshDay);
    document.addEventListener("visibilitychange", refreshDay);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("focus", refreshDay);
      document.removeEventListener("visibilitychange", refreshDay);
    };
  }, []);

  useEffect(() => {
    if (!data || !ready || !current.metric || scrolledToMetric.current) return;
    const card = document.getElementById(`caster-${current.metric}`)?.closest(".caster-card");
    if (!card) return;
    card.scrollIntoView({ block: "start" });
    scrolledToMetric.current = true;
  }, [data, ready, current.metric]);

  async function apply(value: string) {
    lookupAbort.current?.abort();
    const controller = new AbortController();
    lookupAbort.current = controller;
    let account = value.trim();
    setDraft(account);
    setLookupError("");
    setLookupBusy(!!account && !validFid(account));
    try {
      if (account && !validFid(account)) {
        const response = await fetch(`/api/search?${new URLSearchParams({ q: account, exact: "1" })}`, {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]),
        });
        const body = await response.json();
        if (!response.ok) throw new Error(body.error || "Could not find this account.");
        if (typeof body[0]?.fid !== "string" || !validFid(body[0].fid))
          throw new Error("Could not resolve this account. Try their FID.");
        account = body[0].fid;
      }
      if (controller.signal.aborted) return;
      setSelectedUser(account);
      setDraft(account);
      setRetry((count) => count + 1);
      const params = new URLSearchParams(window.location.search);
      params.set("period", params.get("period") || current.period);
      params.delete("end");
      params.delete("share");
      if (account) params.set("user", account);
      else params.delete("user");
      window.history.replaceState(null, "", `/top-casters?${params}`);
    } catch (error) {
      if (!controller.signal.aborted)
        setLookupError(error instanceof Error ? error.message : "Could not find this account.");
    } finally {
      if (!controller.signal.aborted) setLookupBusy(false);
    }
  }

  useEffect(() => {
    if (!retry && key === hydratedKey.current) return;
    hydratedKey.current = "";
    const parsed: CasterSelection = JSON.parse(key);
    const controller = new AbortController();
    void (async () => {
      try {
        const params = new URLSearchParams(casterPath(parsed).split("?")[1]);
        params.set("end", parsed.end);
        const response = await fetch(`/api/top-casters?${params}`, {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(45000)]),
        });
        const body = await response.json();
        if (!response.ok) throw new Error(body.error || "Could not load Top Casters.");
        if (!controller.signal.aborted) setResult({ key, data: body });
      } catch (error) {
        if (!controller.signal.aborted)
          setResult({ key, error: error instanceof Error ? error.message : "Could not load Top Casters." });
      }
    })();
    return () => controller.abort();
  }, [key, retry]);

  function change(period: CasterPeriod) {
    const metric = new URLSearchParams(window.location.search).get("metric");
    scrolledToMetric.current = false;
    const next = {
      ...current,
      period,
      metric: metric && Object.hasOwn(casterMetrics, metric) ? (metric as CasterMetric) : current.metric,
      end: dateKey(new Date()),
    };
    setSelection(next);
    window.history.replaceState(null, "", casterPath(next));
  }

  async function handleShare(metric: CasterMetric, target: ShareTarget, timestamp: number) {
    if (!data || shareGuard.current) return;
    shareGuard.current = true;
    setSharing(true);
    setShareError("");
    let url = "";
    let popup: Window | null = null;
    try {
      popup = target !== "copy" && !(target === "farcaster" && isMiniApp) ? window.open("about:blank", "_blank") : null;
      if (popup) popup.opener = null;
      const prepared = (async () => {
        const response = await fetch("/api/top-casters/share", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ period: current.period, user, metric }),
          signal: AbortSignal.timeout(45000),
        });
        const snapshot = await response.json();
        if (!response.ok) throw new Error(snapshot.error || "Could not prepare this share.");
        url = new URL(
          casterPath(snapshot.selection, String(timestamp), snapshot.id),
          process.env.NEXT_PUBLIC_URL || window.location.origin,
        ).toString();
        return snapshot;
      })();
      // Start clipboard permission while the click still has browser user activation.
      let copyError: unknown;
      const copied =
        target === "copy" && typeof ClipboardItem !== "undefined" && navigator.clipboard?.write
          ? navigator.clipboard
              .write([
                new ClipboardItem({ "text/plain": prepared.then(() => new Blob([url], { type: "text/plain" })) }),
              ])
              .catch((error) => {
                copyError = error;
              })
          : undefined;
      const snapshot = await prepared;
      if (target === "copy") {
        if (copied) {
          await copied;
          if (copyError) throw copyError;
        } else await navigator.clipboard.writeText(url);
        setCopyCount((count) => count + 1);
        return;
      }
      const text = casterShareText(snapshot.selection, snapshot.data, target, fid);
      if (target === "farcaster" && isMiniApp) {
        try {
          await sdk.actions.composeCast({ text, embeds: [url] });
          return;
        } catch {
          /* Use the web composer when native sharing is unavailable. */
        }
      }
      const compose = new URL(target === "x" ? "https://x.com/intent/post" : "https://farcaster.xyz/~/compose");
      compose.searchParams.set("text", text);
      compose.searchParams.set(target === "x" ? "url" : "embeds[]", url);
      if (popup) popup.location.replace(compose.toString());
      else window.open(compose.toString(), "_blank", "noopener,noreferrer");
    } catch (error) {
      popup?.close();
      setShareError(
        url
          ? `Could not share. Copy this link: ${url}`
          : error instanceof Error
            ? error.message
            : "Could not prepare this share. Please try again.",
      );
    } finally {
      shareGuard.current = false;
      setSharing(false);
    }
  }

  return (
    <main className="top-casters-page">
      <header className="topbar">
        <Link className="wordmark" href="/">
          <span className="mark" aria-hidden="true">
            {LOGO_PIXELS.map(([x, y, level], i) => (
              <i key={i} style={{ gridColumn: x + 1, gridRow: y + 1, background: PURPLES[level] }} />
            ))}
          </span>
          faralytics<span className="wordmark-dot">.</span>
        </Link>
      </header>
      <AppNavigation active="top-casters" fids={profile ? [profile.fid] : []} />
      <section className="timeline-intro">
        <h1>
          Top casters<span>.</span>
        </h1>
        <p>The people behind the captured Farcaster activity.</p>
      </section>
      <form
        className="search-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (!lookupBusy && !resolved && draft.trim()) void apply(draft);
        }}
      >
        <AccountSearch
          searchId="caster-account"
          label="Ranking account"
          value={resolved ? (profile.username ? `@${profile.username}` : profile.fid) : draft}
          onChange={(value) => {
            setDraft(value);
            setLookupError("");
            if (selectedUser === null) setSelectedUser(user || "");
          }}
          onSelect={(value) => void apply(value)}
          onReset={() => void apply("")}
          onShowMe={isMiniApp && fid ? () => void apply(fid) : undefined}
          showMeWhenResolved={!!user && user !== fid}
          resolved={resolved}
          profile={resolved ? profile : undefined}
          busy={lookupBusy || (!!user && busy)}
        />
      </form>
      {lookupError && (
        <p className="error-box" role="alert">
          {lookupError}
        </p>
      )}
      <div className="caster-controls">
        <label className="interaction-filter">
          <span>Jump to category</span>
          <select
            aria-label="Jump to category"
            value=""
            onChange={(e) => {
              const card = document.getElementById("caster-" + e.target.value);
              if (card) {
                const params = new URLSearchParams(window.location.search);
                params.set("metric", e.target.value);
                params.delete("share");
                params.delete("ts");
                window.history.replaceState(null, "", "/top-casters?" + params);
                card.tabIndex = -1;
                card.focus({ preventScroll: true });
                card.closest(".caster-card")?.scrollIntoView({ block: "start" });
              }
            }}
            disabled={!data}
          >
            <option value="" disabled>
              Choose a list
            </option>
            {data?.lists.map((l) => (
              <option key={l.metric} value={l.metric}>
                {casterMetrics[l.metric]}
              </option>
            ))}
          </select>
        </label>
        <label className="interaction-filter">
          <span>Timeframe · UTC</span>
          <select
            aria-label="Caster timeframe"
            data-testid="caster-timeframe"
            value={current.period}
            onChange={(event) => change(event.target.value as CasterPeriod)}
          >
            {Object.entries(casterPeriods).map(([key, label]) => (
              <option value={key} key={key}>
                {label}
              </option>
            ))}
            <optgroup label="Calendar years">
              {casterYears(current.end).map((year) => (
                <option key={year} value={year}>
                  {year}
                </option>
              ))}
            </optgroup>
          </select>
        </label>
      </div>
      {busy && (
        <p role="status" className="notice">
          <span className="search-spinner" aria-hidden="true" /> Ranking captured activity…
        </p>
      )}
      {error && (
        <div role="alert" className="error-box">
          {error}{" "}
          <button
            className="button-primary"
            onClick={() => {
              setResult({ key });
              setRetry((count) => count + 1);
            }}
          >
            Try again
          </button>
        </div>
      )}
      {data && (
        <div className="caster-grid" data-testid="top-casters-lists">
          {data.lists.map((list) => (
            <TopCasterList
              key={list.metric}
              list={list}
              profiles={data.profiles}
              user={user}
              viewerFid={fid}
              onSelect={(value) => void apply(value)}
            >
              <ShareActions
                placement="below"
                heading={`share ${casterMetrics[list.metric].toLowerCase()}:`}
                disabled={sharing}
                onShare={(target) => void handleShare(list.metric, target, Date.now())}
              />
              <div className="onchain-actions caster-mint">
                <button
                  type="button"
                  className="mint-button"
                  data-testid="mint-nft"
                  onClick={() =>
                    setMintRequest((previous) => ({
                      selection: { ...current, metric: list.metric },
                      id: (previous?.id ?? 0) + 1,
                    }))
                  }
                >
                  Mint as NFT <span>0.001 ETH ↗</span>
                </button>
              </div>
            </TopCasterList>
          ))}
        </div>
      )}
      {mintRequest && (
        <OnchainActions key={mintRequest.id} snapshot={{ kind: "top-casters", ...mintRequest.selection }} autoMint />
      )}
      {shareError && (
        <p className="error-box" role="alert">
          {shareError}
        </p>
      )}
      <CopyToast count={copyCount} />
    </main>
  );
}
