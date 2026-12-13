"use client";
import { sdk } from "@farcaster/miniapp-sdk";
import { useMiniapp } from "./MiniappProvider";
import { useEffect, useState } from "react";
import Link from "next/link";
import { NumberText } from "./NumberText";
import type { LookupStats } from "~~/lib/lookup-stats";
const number = (value: string) => BigInt(value).toLocaleString("en-US");
const time = (value: string) => new Date(value).toLocaleString("en-GB", { timeZone: "UTC" });
const relativeTime = (value: string, now: number) => {
  const seconds = Math.max(0, Math.floor((now - new Date(value).getTime()) / 1000));
  const [amount, unit] =
    seconds < 60
      ? [seconds, "second"]
      : seconds < 3600
        ? [Math.floor(seconds / 60), "minute"]
        : seconds < 86400
          ? [Math.floor(seconds / 3600), "hour"]
          : [Math.floor(seconds / 86400), "day"];
  return `${amount} ${unit}${amount === 1 ? "" : "s"} ago`;
};
const toolName = (tool: string) =>
  tool === "follow-timeline"
    ? "Follow Timeline"
    : tool === "word-cloud"
      ? "Word Cloud"
      : tool === "peak-hours"
        ? "Peak Hours"
        : tool.replace(/[-_]/g, " ").replace(/^./, (character) => character.toUpperCase());
export function StatsDashboard() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const { ready, isMiniApp, fid } = useMiniapp();
  const owner = isMiniApp && fid === "366713";
  const [totals, setTotals] = useState<LookupStats["totals"]>();
  const [privateData, setData] = useState<LookupStats>();
  const [incoming, setIncoming] = useState<LookupStats>();
  const [tool, setTool] = useState("");
  const [limit, setLimit] = useState(10);
  const data = owner ? privateData : undefined;
  const rows = data?.latest.filter((row) => !tool || row.tool === tool) ?? [];
  const [tab, setTab] = useState<"latest" | "popular" | "users">("latest");
  const [error, setError] = useState("");
  useEffect(() => {
    if (!ready) return;
    if (!owner) {
      setData(undefined);
      setIncoming(undefined);
    }
    let active = true,
      inFlight = false;
    let loaded = false;
    const controller = new AbortController();
    async function refresh() {
      if (inFlight || document.visibilityState === "hidden") return;
      inFlight = true;
      try {
        const token = owner ? (await sdk.quickAuth.getToken()).token : undefined;
        const response = await fetch("/api/stats", {
          headers: token ? { Authorization: "Bearer " + token } : {},
          cache: "no-store",
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(45000)]),
        });
        if (active && (response.status === 401 || response.status === 403)) {
          setData(undefined);
          setIncoming(undefined);
        }
        if (!response.ok) throw new Error("Stats unavailable");
        const result = (await response.json()) as LookupStats;
        if (active) {
          setTotals(result.totals);
          if (owner && result.latest) {
            if (loaded && window.scrollY > 240) setIncoming(result);
            else {
              loaded = true;
              setData(result);
              setIncoming(undefined);
            }
          }
          setError("");
        }
      } catch {
        if (active) setError("Could not refresh stats. Retrying automatically.");
      } finally {
        inFlight = false;
      }
    }
    void refresh();
    const timer = setInterval(() => void refresh(), 10000);
    const visible = () => {
      if (!document.hidden) void refresh();
    };
    document.addEventListener("visibilitychange", visible);
    return () => {
      active = false;
      controller.abort();
      clearInterval(timer);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [owner, ready]);
  function profile(fid: string, tool = "activity", pair: string[] = []) {
    const account = data?.profiles.find((profile) => profile.fid === fid);
    const label = account?.username ? `@${account.username}` : account?.display_name || `FID ${fid}`;
    return (
      <Link
        className="stats-account"
        href={
          tool === "followers"
            ? `/followers?fids=${fid}`
            : tool === "follow-timeline"
              ? `/follow-timeline?target=${fid}`
              : tool === "friendship" && pair.length === 2
                ? `/friendship?first=${pair[0]}&second=${pair[1]}`
                : tool === "interactions"
                  ? `/interactions?user=${fid}`
                  : tool === "word-cloud" || tool === "peak-hours"
                    ? `/${tool}?user=${fid}`
                    : `/?user=${fid}`
        }
      >
        <span>{account?.username || account?.display_name ? label : <NumberText>{label}</NumberText>}</span>
        {account?.username || account?.display_name ? (
          <small>
            FID <NumberText>{fid}</NumberText>
          </small>
        ) : null}
      </Link>
    );
  }
  return (
    <main className="stats-page">
      <header className="topbar">
        <Link className="wordmark" href="/">
          faralytics.
        </Link>
        <span className="stats-live">
          <i />
          Live · updates every <NumberText>10</NumberText>s
        </span>
      </header>
      <h1>Lookup activity</h1>
      <p className="stats-description">
        Each FID counts once per lookup session. Clearing all selected accounts starts a new session.
      </p>
      {error && (
        <p className="error-box" role="alert">
          {error}
        </p>
      )}
      {!totals && !error && <p role="status">Loading lookup stats…</p>}
      {totals && (
        <>
          <div className="stats-overview">
            {[
              ["Chart sessions", totals.sessions],
              ["FID lookups", totals.lookups],
              ["Different FIDs", totals.fids],
            ].map(([label, value]) => (
              <div key={label}>
                <strong>
                  <NumberText>{number(value)}</NumberText>
                </strong>
                <span>{label}</span>
              </div>
            ))}
          </div>
          {!owner && (
            <p className="stats-description">
              Session details are private. Open this page in Farcaster with the creator account to view them.
            </p>
          )}
        </>
      )}
      {data && (
        <>
          {incoming && incoming.latest[0]?.lastViewedAt !== data.latest[0]?.lastViewedAt && (
            <button
              className="audit-action stats-refresh"
              onClick={() => {
                setData(incoming);
                setIncoming(undefined);
                window.scrollTo(0, 0);
              }}
            >
              Show updated lookups ↑
            </button>
          )}
          <p className="stats-updated">
            Updated <NumberText>{time(data.updatedAt)}</NumberText> UTC
          </p>
          {!data.namesAvailable && <p className="notice">Account names are temporarily unavailable. Showing FIDs.</p>}
          <div className="stats-tabs" role="tablist" aria-label="Lookup statistics">
            {(
              [
                ["latest", "Latest"],
                ["popular", "Most looked up"],
                ["users", "Top users"],
              ] as const
            ).map(([key, label], index, tabs) => (
              <button
                key={key}
                type="button"
                role="tab"
                id={`stats-tab-${key}`}
                aria-selected={tab === key}
                aria-controls={`stats-panel-${key}`}
                tabIndex={tab === key ? 0 : -1}
                onClick={() => setTab(key)}
                onKeyDown={(event) => {
                  const next =
                    event.key === "ArrowRight"
                      ? (index + 1) % tabs.length
                      : event.key === "ArrowLeft"
                        ? (index + tabs.length - 1) % tabs.length
                        : event.key === "Home"
                          ? 0
                          : event.key === "End"
                            ? tabs.length - 1
                            : -1;
                  if (next < 0) return;
                  event.preventDefault();
                  setTab(tabs[next][0]);
                  document.getElementById(`stats-tab-${tabs[next][0]}`)?.focus();
                }}
              >
                {label}
              </button>
            ))}
          </div>
          <section
            className="stats-panel"
            id="stats-panel-popular"
            role="tabpanel"
            aria-labelledby="stats-tab-popular"
            hidden={tab !== "popular"}
          >
            <h2 id="popular-heading">Most looked-up FIDs</h2>
            <p>
              All-time chart sessions · top <NumberText>20</NumberText>
            </p>
            {data.popular.length ? (
              <ol className="stats-ranking">
                {data.popular.map((row, index) => (
                  <li key={row.fid}>
                    <span className="stats-rank">
                      <NumberText>{String(index + 1)}</NumberText>
                    </span>
                    {profile(row.fid)}
                    <strong>
                      <NumberText>{number(row.lookups)}</NumberText>
                      <small>sessions</small>
                    </strong>
                  </li>
                ))}
              </ol>
            ) : (
              <p>No lookups recorded yet.</p>
            )}
          </section>
          <section
            className="stats-panel"
            id="stats-panel-latest"
            role="tabpanel"
            aria-labelledby="stats-tab-latest"
            hidden={tab !== "latest"}
          >
            <h2 id="latest-heading">Latest lookups</h2>
            <p>
              Latest <NumberText>50</NumberText> sessions · most recently updated first · UTC
            </p>
            <select
              aria-label="Filter by tool"
              className="audit-action"
              value={tool}
              onChange={(e) => {
                setTool(e.target.value);
                setLimit(10);
              }}
            >
              <option value="">All tools</option>
              {Array.from(new Set([...data.latest.map((row) => row.tool), tool]))
                .filter(Boolean)
                .map((t) => (
                  <option key={t} value={t}>
                    {toolName(t)}
                  </option>
                ))}
            </select>
            {rows.length ? (
              <div className="stats-table-scroll">
                <table className="stats-table">
                  <thead>
                    <tr>
                      <th>Last viewed</th>
                      <th>Looked up by</th>
                      <th>Viewed accounts</th>
                      <th>Tool</th>
                      <th>Session</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.slice(0, limit).map((row) => (
                      <tr key={row.lookupId}>
                        <td>
                          <time dateTime={row.lastViewedAt} title={`${time(row.lastViewedAt)} UTC`}>
                            <NumberText>{relativeTime(row.lastViewedAt, now)}</NumberText>
                          </time>
                        </td>
                        <td data-label="Looked up by">
                          {row.viewerFid ? profile(row.viewerFid) : <span className="stats-anonymous">Anonymous</span>}
                        </td>
                        <td data-label="Viewed accounts">
                          <div className="stats-viewed">
                            {row.fids.map((fid) => (
                              <div key={fid}>{profile(fid, row.tool, row.fids)}</div>
                            ))}
                            {Number(row.accountCount) > row.fids.length && (
                              <span>
                                +<NumberText>{String(Number(row.accountCount) - row.fids.length)}</NumberText> more
                              </span>
                            )}
                          </div>
                        </td>
                        <td>
                          <span
                            className={`stats-tool ${row.tool === "friendship" ? "tool-friendship" : row.tool === "activity" ? "tool-activity" : row.tool === "followers" ? "tool-followers" : ""}`}
                          >
                            {toolName(row.tool)}
                          </span>
                        </td>
                        <td>
                          <code title={row.lookupId}>{row.lookupId.slice(0, 8)}</code>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {rows.length > limit && (
                  <button className="audit-action" onClick={() => setLimit((l) => l + 10)}>
                    Show more sessions
                  </button>
                )}
              </div>
            ) : (
              <p>No lookups recorded yet.</p>
            )}
          </section>
          <section
            className="stats-panel"
            id="stats-panel-users"
            role="tabpanel"
            aria-labelledby="stats-tab-users"
            hidden={tab !== "users"}
          >
            <h2>Top users</h2>
            <p>
              Ranked by chart sessions initiated · top <NumberText>20</NumberText> identified viewers. Anonymous
              sessions are not attributed to an identified user.
            </p>
            {data.topUsers.length ? (
              <ol className="stats-ranking">
                {data.topUsers.map((row, index) => (
                  <li key={row.fid}>
                    <span className="stats-rank">
                      <NumberText>{String(index + 1)}</NumberText>
                    </span>
                    {profile(row.fid)}
                    <strong>
                      <NumberText>{number(row.lookups)}</NumberText>
                      <small>initiated</small>
                    </strong>
                  </li>
                ))}
              </ol>
            ) : (
              <p>No identified viewers yet.</p>
            )}
          </section>
        </>
      )}
    </main>
  );
}
