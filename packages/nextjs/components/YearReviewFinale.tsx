import dynamic from "next/dynamic";
import { useCallback, useRef, useState, type ReactNode } from "react";
import type { PreparedNFT } from "~~/lib/ipfs";
import type { YearReview } from "~~/lib/year-review";

const OnchainActions = dynamic(() => import("./OnchainActions"), {
  ssr: false,
  loading: () => <div className="review-wallet-placeholder" aria-hidden="true" />,
});
const formats = { farcaster: "Farcaster", x: "X", square: "NFT artwork" } as const;
type Format = keyof typeof formats;

export function YearReviewFinale({
  data,
  chapterQuery,
  artwork,
  previewOnly,
  hasActivity,
  children,
}: {
  data: YearReview;
  chapterQuery?: string;
  artwork: string;
  previewOnly: boolean;
  hasActivity: boolean;
  children: ReactNode;
}) {
  const gallery = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [showControls, setShowControls] = useState(true);
  const available = (Object.keys(formats) as Format[]).filter((key) => key !== "square" || hasActivity);
  const [format, setFormat] = useState<Format>("farcaster");
  const [square, setSquare] = useState("");
  const [failure, setFailure] = useState<Format>();
  const failed = failure === format;
  const [loaded, setLoaded] = useState(false);
  const [retry, setRetry] = useState(0);
  const { fid } = data.profile;
  const end = data.end;
  // Share one preparation between the square preview and the wallet dialog. Its
  // timestamp, avatars and signed content addresses must not change on click.
  const pending = useRef<Promise<PreparedNFT> | null>(null);
  const prepareReview = useCallback(() => {
    pending.current ??= fetch("/api/nft/prepare", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "year-review", user: fid, end, chapterQuery }),
      signal: AbortSignal.timeout(65000),
    })
      .then(async (response) => {
        if (!response.ok) throw new Error("Could not prepare recap.");
        const body = await response.json();
        if (!body.imageBase64 || (!previewOnly && !body.metadataURI)) throw new Error("Missing recap artwork.");
        setSquare("data:image/png;base64," + body.imageBase64);
        return body;
      })
      .catch((error) => {
        pending.current = null;
        throw error;
      });
    return pending.current;
  }, [fid, end, previewOnly, chapterQuery]);
  function select(next: Format) {
    setFormat(next);
    setFailure(undefined);
    setLoaded(false);
    setRetry((n) => n + 1);
    if (next === "square") void prepareReview().catch(() => setFailure("square"));
  }
  const src = format === "square" ? square : artwork.replace("farcaster.png", format + ".png");
  const alt = `2026 in review · ${formats[format]}${format === "square" ? "" : " share image"}`;
  const index = available.indexOf(format);
  function move(direction: number) {
    select(available[(index + direction + available.length) % available.length]);
    setShowControls(true);
  }
  const status = failed ? (
    <p role="alert">
      Preview unavailable.{" "}
      <button type="button" onClick={() => select(format)}>
        Retry
      </button>
    </p>
  ) : (
    !loaded && (
      <p role="status">
        <span className="search-spinner" aria-hidden="true" />
        <span>Generating recap image…</span>
      </p>
    )
  );
  const actions = (
    <div className="year-review-actions">
      {children}
      {hasActivity && !previewOnly && (
        <OnchainActions
          snapshot={{ kind: "year-review", user: fid, end, chapterQuery }}
          prepareReview={prepareReview}
        />
      )}
    </div>
  );
  if (!chapterQuery)
    return (
      <div className="review-celebration">
        <picture>
          <source media="(prefers-reduced-motion: reduce)" srcSet="/review-tree-still.webp" />
          <img
            width="320"
            height="360"
            src="/review-tree.webp"
            alt="Faralytics arrow turning into a decorated Christmas tree"
          />
        </picture>
        <p className="review-greeting">
          Happy New Year! <strong>2027</strong>
        </p>
        {actions}
      </div>
    );
  return (
    <div className="review-finish">
      <div>
        <div className="review-formats" role="group" aria-label="Artwork preview">
          {available.map((key) => (
            <button
              type="button"
              key={key}
              aria-pressed={key === format}
              onClick={() => {
                if (key !== format) select(key);
              }}
            >
              {formats[key]}
            </button>
          ))}
        </div>
        <figure className="year-review-artwork" data-format={format} aria-busy={!loaded && !failed}>
          {status}
          <button
            type="button"
            className="recap-expand"
            ref={opener}
            aria-label={`Open ${formats[format]} in recap gallery`}
            aria-haspopup="dialog"
            disabled={!loaded || failed}
            onClick={() => {
              setExpanded(true);
              setShowControls(true);
              gallery.current?.showModal();
            }}
          >
            {src && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                key={retry}
                src={src}
                alt={alt}
                width={1200}
                height={format === "square" ? 1200 : format === "x" ? 600 : 800}
                onLoad={() => {
                  setFailure(undefined);
                  setLoaded(true);
                }}
                onError={() => setFailure(format)}
                style={{ visibility: loaded ? "visible" : "hidden" }}
              />
            )}
          </button>
        </figure>
        <dialog
          className="recap-gallery"
          role="dialog"
          aria-label="Recap gallery"
          ref={gallery}
          data-controls={showControls || !loaded || failed}
          onClose={() => {
            setExpanded(false);
            swipe.current = null;
            (opener.current?.disabled
              ? opener.current
                  .closest(".review-finish")
                  ?.querySelector<HTMLButtonElement>(".review-formats [aria-pressed=true]")
              : opener.current
            )?.focus({ preventScroll: true });
          }}
          onKeyDown={(event) => {
            if (event.key === "Tab") setShowControls(true);
            if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
              event.preventDefault();
              move(event.key === "ArrowRight" ? 1 : -1);
            }
          }}
          onTouchStart={(event) => {
            const touch = event.touches[0];
            swipe.current =
              event.touches.length === 1 && !(event.target as Element).closest("button")
                ? { x: touch.clientX, y: touch.clientY }
                : null;
          }}
          onTouchEnd={(event) => {
            const start = swipe.current;
            swipe.current = null;
            if (!start || (window.visualViewport && window.visualViewport.scale > 1)) return;
            const touch = event.changedTouches[0];
            const dx = touch.clientX - start.x,
              dy = touch.clientY - start.y;
            if (Math.abs(dx) > 48 && Math.abs(dx) > 2 * Math.abs(dy)) {
              event.preventDefault();
              move(dx < 0 ? 1 : -1);
            }
          }}
        >
          <button
            className="recap-gallery-close"
            type="button"
            aria-label="Close gallery"
            onClick={() => gallery.current?.close()}
          >
            <svg
              width="22"
              height="22"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
          {expanded &&
            (status || (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={src} alt={alt} draggable={false} onClick={() => setShowControls((visible) => !visible)} />
            ))}
          <div className="recap-gallery-controls">
            <button type="button" aria-label="Previous image" onClick={() => move(-1)}>
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <path d="m15 5-7 7 7 7" />
              </svg>
            </button>
            <span aria-live="polite" aria-atomic="true">
              {formats[format]}{" "}
              <small>
                {index + 1} / {available.length}
              </small>
            </span>
            <button type="button" aria-label="Next image" onClick={() => move(1)}>
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <path d="m9 5 7 7-7 7" />
              </svg>
            </button>
          </div>
        </dialog>
      </div>
      {actions}
    </div>
  );
}
