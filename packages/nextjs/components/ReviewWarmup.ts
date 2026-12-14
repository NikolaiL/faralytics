import { useEffect, useRef } from "react";

// Next dispatches HEAD to the same GET handler but drops the PNG body. A
// crawler can reuse the server's rendered card without a phone downloading it.
export function useReviewWarmup(artwork: string, advanced: boolean, nearEnd: boolean) {
  const warmed = useRef(new Set<string>());
  useEffect(() => {
    if (!advanced || !artwork) return;
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } })
      .connection;
    if (connection?.saveData || connection?.effectiveType?.includes("2g")) return;
    const timer = window.setTimeout(() => {
      const warm = (src: string) => {
        if (warmed.current.has(src)) return;
        warmed.current.add(src);
        void fetch(src, { method: "HEAD", priority: "low" })
          .then((response) => {
            if (!response.ok) warmed.current.delete(src);
          })
          .catch(() => warmed.current.delete(src));
      };
      warm(artwork);
      if (nearEnd) warm(artwork.replace("farcaster.png", "x.png"));
    }, 400);
    return () => window.clearTimeout(timer);
  }, [artwork, advanced, nearEnd]);
}
