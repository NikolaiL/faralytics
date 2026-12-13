"use client";

import dynamic from "next/dynamic";
import { sdk } from "@farcaster/miniapp-sdk";
import { ShareActions } from "./ShareActions";
import { ChartImages } from "./ChartImages";
import { CopyToast } from "./CopyToast";
import type { ShareTarget } from "~~/lib/share-credit";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useLookupLog } from "~~/hooks/useLookupLog";
import { PURPLES, utcDate } from "~~/lib/activity";
import { LOGO_PIXELS } from "~~/lib/brand";
import {
  postingLeaders,
  type PostingSlot,
  peakParams,
  peakShareText,
  peakYears,
  peakActor,
  peakColors as colors,
  weekdays,
  interval,
  hour,
  weekdayOccurrences,
  type PeakSelection,
  peakPeriods,
  peakSummary,
  peakTypes,
  type PeakData,
  type PeakPeriod,
  type PeakType,
} from "~~/lib/peak-hours";
import { AccountSearch } from "./AccountSearch";
import { AddMiniappButton } from "./AddMiniappButton";
import { AppNavigation } from "./AppNavigation";
import { useMiniapp } from "./MiniappProvider";

const OnchainActions = dynamic(() => import("./OnchainActions"), { ssr: false });
const number = (v: number) => v.toLocaleString("en-US", { maximumFractionDigits: 2 });
const dates = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

function PostResponses({ selection }: { selection: PeakSelection }) {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<PostingSlot[]>();
  const [error, setError] = useState(false);
  const query = peakParams(selection);
  useEffect(() => {
    if (!open || rows) return;
    const controller = new AbortController();
    setError(false);
    void fetch("/api/peak-hours?view=responses&" + query, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const result = await response.json();
        if (!controller.signal.aborted) setRows(result);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      });
    return () => controller.abort();
  }, [open, query, rows]);
  const leaders = postingLeaders(rows ?? []);
  const sufficient = leaders.some((r) => r.posts >= 3);
  return (
    <details className="posting-view" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>When did your posts get the most responses?</summary>
      <p>
        Likes, replies and recasts from others in the first 24 hours per original post, grouped by posting time in UTC.
        The final day is reserved for responses. Captured actions include reactions later removed.
      </p>
      {error ? (
        <p role="alert">Could not load responses. Close and reopen to retry.</p>
      ) : !rows ? (
        <p role="status">
          <span className="search-spinner" /> Counting responses…
        </p>
      ) : leaders.length === 0 ? (
        <p>No eligible original posts in this period.</p>
      ) : (
        <>
          <p>
            {sufficient
              ? "Highest averages for slots with at least three posts."
              : "Too few posts to rank by response rate. Showing the most used slots."}
          </p>
          <table>
            <thead>
              <tr>
                <th>Posted</th>
                <th>Posts</th>
                <th>Responses</th>
                <th>Per post</th>
              </tr>
            </thead>
            <tbody>
              {leaders.map((r) => (
                <tr key={r.dow * 24 + r.hour}>
                  <th>
                    {weekdays[r.dow - 1].slice(0, 3)} {hour(r.hour)}:00
                  </th>
                  <td>{number(r.posts)}</td>
                  <td>{number(r.responses)}</td>
                  <td>{number(r.responses / r.posts)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </details>
  );
}
function LocalSlot({ slot }: { slot: number }) {
  const [local, setLocal] = useState("");
  useEffect(() => {
    const day = new Date();
    day.setUTCHours(slot % 24, 0, 0, 0);
    day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7) + Math.floor(slot / 24));
    setLocal(
      day.toLocaleString("en-GB", { weekday: "short", hour: "2-digit", minute: "2-digit", timeZoneName: "short" }),
    );
  }, [slot]);
  return local ? <span> · This week in your time zone: {local}</span> : null;
}
function PeakChart({ data, type }: { data: PeakData; type: PeakType }) {
  const { slots, days, hours, levels, total, best } = useMemo(
    () => peakSummary(data.counts, type),
    [data.counts, type],
  );
  const [selection, setSelection] = useState<number | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const selected = selection ?? best ?? 0;
  const active = hover ?? selected;
  const day = Math.floor(active / 24);
  const h = active % 24;
  const bestDay = days.indexOf(Math.max(...days));
  const bestHour = hours.indexOf(Math.max(...hours));
  const actor = peakActor(data.profile);
  const occurrences = weekdayOccurrences(data.start, data.end, day);
  return (
    <section className="peak-panel" aria-label="Activity by weekday and hour">
      <div className="peak-heading">
        <div>
          <h2>{actor}</h2>
          <p>{dates.formatRange(utcDate(data.start), utcDate(data.end))} · UTC</p>
        </div>
        <div className="peak-total">
          <strong>{number(total)}</strong>{" "}
          {type === "all" ? "actions" : type === "engagement" ? "interactions" : peakTypes[type].toLowerCase()}
        </div>
      </div>
      {best === null ? (
        <p className="peak-state">No matching activity in this period. Try a different action or a longer period.</p>
      ) : (
        <>
          <div className="peak-answer">
            <span>Highest activity slot · UTC</span>
            <strong>
              {weekdays[Math.floor(best / 24)]} · {interval(best % 24)}
            </strong>
            <span>
              {number(slots[best])} total <LocalSlot slot={best} />
            </span>
          </div>
          <div
            className="peak-grid"
            role="group"
            aria-label="Hourly totals in UTC. Use the arrow keys to explore."
            onMouseLeave={() => setHover(null)}
          >
            {[0, 12].map((start) => (
              <div className="peak-half" key={start}>
                <div className="peak-row peak-axis" aria-hidden="true">
                  <span>UTC</span>
                  {hours.slice(start, start + 12).map((_, offset) => (
                    <span className={h === start + offset ? "is-active" : ""} key={offset}>
                      {hour(start + offset)}
                    </span>
                  ))}
                </div>
                {weekdays.map((name, d) => (
                  <div className="peak-row" key={name}>
                    <span aria-hidden="true" className={day === d ? "is-active" : ""}>
                      {name.slice(0, 3)}
                    </span>
                    {slots.slice(d * 24 + start, d * 24 + start + 12).map((count, offset) => {
                      const i = d * 24 + start + offset;
                      return (
                        <button
                          key={i}
                          type="button"
                          id={`peak-cell-${i}`}
                          aria-label={`${name}, ${interval(i % 24)} UTC, ${number(count)} actions`}
                          tabIndex={selected === i ? 0 : -1}
                          aria-pressed={selected === i}
                          data-active={active === i}
                          style={{ backgroundColor: colors[levels[i]] }}
                          onMouseEnter={() => setHover(i)}
                          onClick={() => {
                            setHover(null);
                            setSelection(i);
                          }}
                          onFocus={() => {
                            setHover(null);
                            setSelection(i);
                          }}
                          onKeyDown={(event) => {
                            const next =
                              event.key === "ArrowLeft" && i % 24 > 0
                                ? i - 1
                                : event.key === "ArrowRight" && i % 24 < 23
                                  ? i + 1
                                  : event.key === "ArrowUp" && d > 0
                                    ? i - 24
                                    : event.key === "ArrowDown" && d < 6
                                      ? i + 24
                                      : null;
                            if (next !== null) {
                              event.preventDefault();
                              document.getElementById("peak-cell-" + next)?.focus();
                            }
                          }}
                        />
                      );
                    })}
                  </div>
                ))}
              </div>
            ))}
          </div>
          <div className="peak-below">
            <div className="peak-readout">
              <b>
                {weekdays[day]} · {interval(h)} UTC
              </b>
              <span>
                <strong>{number(slots[active])}</strong> total
                {occurrences > 1 && (
                  <>
                    {" "}
                    · <strong>{number(slots[active] / occurrences)}</strong> per week
                  </>
                )}
              </span>
            </div>
            <div className="peak-legend">
              Less{" "}
              {colors.map((color) => (
                <i key={color} style={{ backgroundColor: color }} />
              ))}{" "}
              Peak
            </div>
          </div>
          <dl className="peak-stats">
            <div>
              <dt>Peak slot · UTC</dt>
              <dd>
                {weekdays[Math.floor(best / 24)].slice(0, 3)} · {hour(best % 24)}:00
              </dd>
              <dd className="peak-detail">{number(slots[best])} total</dd>
            </div>
            <div>
              <dt>Busiest day</dt>
              <dd>{weekdays[bestDay]}</dd>
              <dd className="peak-detail">{number(days[bestDay])} total</dd>
            </div>
            <div>
              <dt>Hour across all days</dt>
              <dd>{hour(bestHour)}:00 UTC</dd>
              <dd className="peak-detail">{number(hours[bestHour])} total</dd>
            </div>
          </dl>
        </>
      )}
    </section>
  );
}

export function PeakHoursExplorer({ initial, anchored }: { initial: PeakSelection; anchored: boolean }) {
  const initialUser = initial.user ?? "";
  const [copyCount, setCopyCount] = useState(0);
  const [shareError, setShareError] = useState("");
  const { isMiniApp, fid } = useMiniapp();
  const [draft, setDraft] = useState(initialUser);
  const [request, setRequest] = useState({
    user: initialUser,
    period: initial.period,
    end: anchored ? initial.end : undefined,
  });
  const [type, setType] = useState(initial.type);
  const [result, setResult] = useState<{ request: typeof request; data?: PeakData; error?: string }>();
  const [meaningful, setMeaningful] = useState(false);
  const { user, period } = request;
  const current = result?.request === request ? result : undefined;
  const data = current?.data;
  const profile = data?.profile;
  const resolved = !!profile && draft === user;
  const reset = useLookupLog(
    profile && data ? { tool: "peak-hours", fids: [profile.fid], period, end: data.end } : null,
  );

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ period: request.period });
    if (request.end) params.set("end", request.end);
    if (request.user) params.set("user", request.user);
    void (async () => {
      try {
        const response = await fetch("/api/peak-hours?" + params, { signal: controller.signal });
        const body = await response.json();
        if (!response.ok) throw new Error(body.error || "Could not load peak hours.");
        if (!controller.signal.aborted) setResult({ request, data: body });
      } catch (error) {
        if (!controller.signal.aborted)
          setResult({ request, error: error instanceof Error ? error.message : "Could not load peak hours." });
      }
    })();
    return () => controller.abort();
  }, [request]);

  function apply(actor: string, nextPeriod = period, nextType = type) {
    const nextUser = actor.trim();
    if (user !== nextUser) reset();
    setMeaningful(true);
    setShareError("");
    const end = nextPeriod === period ? request.end : undefined;
    if (user !== nextUser || period !== nextPeriod || current?.error) {
      setDraft(nextUser);
      setRequest({ user: nextUser, period: nextPeriod, end });
    }
    setType(nextType);
    const params = new URLSearchParams();
    if (end) params.set("end", end);
    if (nextUser) params.set("user", nextUser);
    if (nextPeriod !== "28") params.set("period", nextPeriod);
    if (nextType !== "all") params.set("type", nextType);
    window.history.replaceState(null, "", params.size ? "/peak-hours?" + params : "/peak-hours");
  }
  function lookup(actor: string) {
    setDraft(actor.trim());
    apply(actor);
  }
  const years =
    data?.years ?? (result?.request.user === user ? result.data?.years : undefined) ?? peakYears(initial.end);
  const selection: PeakSelection = { user: profile?.fid, period, type, end: data?.end ?? initial.end };
  const shareable = !!data && peakSummary(data.counts, type).total > 0;
  async function share(target: ShareTarget) {
    if (!data || !shareable) return;
    setShareError("");
    const url = new URL(
      "/peak-hours?" + peakParams(selection),
      process.env.NEXT_PUBLIC_URL || window.location.origin,
    ).toString();
    if (target === "copy") {
      try {
        await navigator.clipboard.writeText(url);
        setCopyCount((count) => count + 1);
      } catch {
        setShareError("Copy this link " + url);
      }
      return;
    }
    const text = peakShareText(data, selection, target, isMiniApp ? fid : undefined);
    if (target === "farcaster" && isMiniApp) {
      try {
        await sdk.actions.composeCast({ text, embeds: [url] });
        return;
      } catch {
        /* Use the browser composer if the host lacks composeCast. */
      }
    }
    const compose = new URL(target === "x" ? "https://x.com/intent/post" : "https://farcaster.xyz/~/compose");
    compose.searchParams.set("text", text);
    compose.searchParams.set(target === "x" ? "url" : "embeds[]", url);
    window.open(compose.toString(), "_blank", "noopener,noreferrer");
  }
  return (
    <main className="peak-page">
      <header className="topbar">
        <Link className="wordmark" href="/">
          <span className="mark" aria-hidden="true">
            {LOGO_PIXELS.map(([x, y, level], i) => (
              <i key={i} style={{ gridColumn: x + 1, gridRow: y + 1, background: PURPLES[level] }} />
            ))}
          </span>
          faralytics<span className="wordmark-dot">.</span>
        </Link>
        <ShareActions placement="header" heading="Share peak hours" disabled={!shareable} onShare={share} />
      </header>
      <AppNavigation active="peak-hours" fids={profile ? [profile.fid] : []} />
      <section className="timeline-intro">
        <h1>
          Peak Hours<span>.</span>
        </h1>
        <p>
          {type === "engagement"
            ? "Engagement counts likes, replies and recasts sent by the selected actor."
            : "See when Farcaster or a specific account is most active."}
        </p>
      </section>
      <div className="peak-filters">
        <form
          className="search-form"
          onSubmit={(event) => {
            event.preventDefault();
            if (!resolved && draft.trim()) lookup(draft);
          }}
        >
          <div className="peak-label">
            <label htmlFor="peak-actor-input">Actor</label>
            {user && (
              <button type="button" onClick={() => lookup("")}>
                Show everyone
              </button>
            )}
          </div>
          <AccountSearch
            searchId="peak-actor"
            label="Actor"
            placeholder="Everyone"
            value={resolved && profile.username ? "@" + profile.username : draft}
            onChange={(value) => {
              setDraft(value);
              if (!value && user) lookup("");
            }}
            onReset={() => lookup("")}
            onSelect={lookup}
            onShowMe={isMiniApp && fid ? () => lookup(fid) : undefined}
            resolved={resolved}
            profile={resolved ? profile : undefined}
            busy={!current && !!user}
          />
        </form>
        <label className="interaction-filter">
          Action type
          <select value={type} onChange={(e) => apply(user, period, e.target.value as PeakType)}>
            {Object.entries(peakTypes).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className="interaction-filter">
          Period
          <select value={period} onChange={(e) => apply(user, e.target.value as PeakPeriod)}>
            {Object.entries(peakPeriods).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
            <option value="all">All time</option>
            {period.length === 4 && !years.includes(period) && <option value={period}>{period}</option>}
            {years.map((year) => (
              <option key={year} value={year}>
                {year}
              </option>
            ))}
          </select>
        </label>
      </div>
      {current?.error ? (
        <div role="alert" className="peak-state">
          {current.error} <button onClick={() => setRequest({ ...request })}>Retry</button>
        </div>
      ) : data ? (
        <>
          <PeakChart data={data} type={type} key={type} />
          {profile && <PostResponses key={profile.fid + period + data.end} selection={selection} />}
          <p className="peak-note">
            Each cell shows the total for that hour across complete UTC days.{" "}
            {data.catchingUp && "Data is catching up. "}
            {data.coverage}
          </p>
        </>
      ) : (
        <div role="status" className="peak-state">
          <span className="search-spinner" /> Loading peak hours…
        </div>
      )}
      {shareable && (
        <>
          <ShareActions placement="below" heading="Share peak hours" disabled={false} onShare={share} />
          <CopyToast count={copyCount} />
          {shareError && (
            <p className="notice" role="status">
              {shareError}
            </p>
          )}
          <OnchainActions snapshot={{ kind: "peak-hours", ...selection }} />
          <ChartImages
            previewOnly
            basePath="/api/og/peak-hours"
            params={peakParams(selection)}
            filename="faralytics-peak-hours"
            label="Preview share image"
          />
        </>
      )}
      <footer>
        <AddMiniappButton meaningfulInteraction={meaningful} />
      </footer>
    </main>
  );
}
