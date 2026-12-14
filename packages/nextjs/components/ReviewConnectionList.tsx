import { useEffect, useRef, useState } from "react";
import { sdk } from "@farcaster/miniapp-sdk";
import { AvatarImage } from "~~/components/AvatarImage";
import { TimelineTime } from "~~/components/TimelineTime";
import { useMiniapp } from "~~/components/MiniappProvider";
import type { ConnectionKind, ConnectionPage } from "~~/lib/review-connections";

export function ReviewConnectionList({
  fid,
  end,
  kind,
  title,
  total,
  onClose,
}: {
  fid: string;
  end: string;
  kind: ConnectionKind;
  title: string;
  total: number;
  onClose: () => void;
}) {
  const { isMiniApp } = useMiniapp();
  const dialog = useRef<HTMLDialogElement>(null);
  const [now, setNow] = useState(() => Date.now());
  const [page, setPage] = useState<ConnectionPage>({ people: [], next: null });
  const [request, setRequest] = useState<{ before?: string }>({});
  const [status, setStatus] = useState<"loading" | "failed" | "ready">("loading");
  useEffect(() => {
    const modal = dialog.current!;
    modal.showModal();
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      clearInterval(timer);
      modal.close();
    };
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ fid, end, kind, ...request });
    async function load() {
      try {
        const response = await fetch("/api/year-in-review/connections?" + params, {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(22000)]),
        });
        if (!response.ok) throw new Error();
        const data: ConnectionPage = await response.json();
        if (controller.signal.aborted) return;
        setPage((old) => ({ people: [...old.people, ...data.people], next: data.next }));
        setStatus("ready");
      } catch {
        if (!controller.signal.aborted) setStatus("failed");
      }
    }
    void load();
    return () => controller.abort();
  }, [fid, end, kind, request]);
  function more() {
    setStatus("loading");
    setRequest(page.next ? { before: page.next } : {});
  }
  return (
    <dialog
      className="review-people-dialog"
      ref={dialog}
      aria-labelledby="review-list-heading"
      onClose={(e) => {
        if (!e.currentTarget.open) onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) dialog.current?.close();
      }}
    >
      <header>
        <div>
          <h3 id="review-list-heading">
            {title} <span>{total.toLocaleString("en-US")}</span>
          </h3>
          <small>Latest {kind.startsWith("un") ? "unfollow" : "follow"} per person in 2026</small>
        </div>
        <button type="button" aria-label="Close list" onClick={() => dialog.current?.close()}>
          ×
        </button>
      </header>
      <div className="review-list-scroll">
        <ul>
          {page.people.map(({ profile, timestamp }) => {
            const href = "https://farcaster.xyz/" + (profile.username || "~/profiles/" + profile.fid);
            return (
              <li key={profile.fid}>
                <a
                  href={href}
                  target="_blank"
                  rel="noreferrer"
                  onClick={(event) => {
                    const id = Number(profile.fid);
                    if (!isMiniApp || !Number.isSafeInteger(id)) return;
                    event.preventDefault();
                    void sdk.actions
                      .viewProfile({ fid: id })
                      .catch(() => sdk.actions.openUrl(href))
                      .catch(() => {});
                  }}
                >
                  <span className="result-avatar" aria-hidden="true">
                    {(profile.username || "fc").slice(0, 2).toUpperCase()}
                    <AvatarImage source={profile.pfp_url} size={38} />
                  </span>
                  <strong>{profile.username ? "@" + profile.username : "FID " + profile.fid}</strong>
                </a>
                <TimelineTime timestamp={timestamp} now={now} />
              </li>
            );
          })}
        </ul>
        <div className="review-list-status" role="status">
          {status === "loading" ? (
            <>
              <span className="search-spinner" aria-hidden="true" /> Loading people…
            </>
          ) : status === "failed" ? (
            <>
              Couldn’t load people.{" "}
              <button type="button" onClick={more}>
                Retry
              </button>
            </>
          ) : page.next ? (
            <button type="button" onClick={more}>
              Load more
            </button>
          ) : !page.people.length ? (
            "No matching accounts."
          ) : null}
        </div>
      </div>
    </dialog>
  );
}
