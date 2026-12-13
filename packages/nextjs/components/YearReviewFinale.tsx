import dynamic from "next/dynamic";
import { useCallback, useRef, useState, type ReactNode } from "react";
import type { PreparedNFT } from "~~/lib/ipfs";
import type { YearReview } from "~~/lib/year-review";

const OnchainActions = dynamic(() => import("./OnchainActions"), { ssr: false });
const formats = { farcaster: "Farcaster", x: "X", square: "NFT artwork" } as const;
type Format = keyof typeof formats;

export function YearReviewFinale({
  data,
  artwork,
  previewOnly,
  hasActivity,
  children,
}: {
  data: YearReview;
  artwork: string;
  previewOnly: boolean;
  hasActivity: boolean;
  children: ReactNode;
}) {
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
      body: JSON.stringify({ kind: "year-review", user: fid, end }),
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
  }, [fid, end, previewOnly]);
  function select(next: Format) {
    setFormat(next);
    setFailure(undefined);
    setLoaded(false);
    setRetry((n) => n + 1);
    if (next === "square") void prepareReview().catch(() => setFailure("square"));
  }
  const src = format === "square" ? square : artwork.replace("farcaster.png", format + ".png");
  return (
    <div className="review-finish">
      <div>
        <div className="review-formats" role="group" aria-label="Artwork preview">
          {(Object.keys(formats) as Format[]).map((key) =>
            key === "square" && !hasActivity ? null : (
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
            ),
          )}
        </div>
        <figure className="year-review-artwork" data-format={format} aria-busy={!loaded && !failed}>
          {failed ? (
            <p role="alert">
              Preview unavailable. <button onClick={() => select(format)}>Retry</button>
            </p>
          ) : (
            !loaded && (
              <p role="status">
                <span className="search-spinner" aria-hidden="true" />
                <span>Generating recap image…</span>
              </p>
            )
          )}
          {src && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={retry}
              src={src}
              alt={`2026 in review · ${formats[format]} ${format === "square" ? "" : "share image"}`}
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
        </figure>
      </div>
      <div className="year-review-actions">
        {children}
        {hasActivity && !previewOnly && (
          <OnchainActions snapshot={{ kind: "year-review", user: fid, end }} prepareReview={prepareReview} />
        )}
        <p className="review-toast">Here’s to 2027!</p>
      </div>
    </div>
  );
}
