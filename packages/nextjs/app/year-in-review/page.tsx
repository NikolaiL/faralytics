import "~~/styles/year-review.css";
import { parseSection, sectionQuery, sectionHeading } from "~~/lib/review-selection";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { YearReviewExplorer } from "~~/components/YearReviewExplorer";
import { YearReviewFireworks } from "~~/components/YearReviewFireworks";
import { yearReviewAccess, yearReviewCanMint, yearReviewIsPublic } from "~~/lib/year-review-access";
import { yearReviewEnd, yearReviewPath, yearReviewYear } from "~~/lib/year-review";
import { isProtectedYearReviewShare, protectedYearReviewShareEnd } from "~~/lib/year-review-share";

type PageProps = { searchParams: Promise<Record<string, string | string[] | undefined>> };
const title = `${yearReviewYear} Year in Review — Faralytics`;

export async function generateMetadata({ searchParams }: PageProps): Promise<Metadata> {
  const metadata = { title, robots: { index: false, follow: false } };
  const params = await searchParams;
  const { end, ts, share } = params;
  const user = params.user || params.fid || "";
  if (typeof user !== "string" || (user && !/^@?[a-z0-9][a-z0-9.-]{0,62}$/i.test(user))) return metadata;
  try {
    const timestamp = user && typeof ts === "string" && /^\d{13}$/.test(ts) ? ts : undefined;
    const signedEnd = protectedYearReviewShareEnd(share, end);
    const shared = !!signedEnd && isProtectedYearReviewShare(user, signedEnd, ts, share);
    if (!yearReviewIsPublic() && !shared) return metadata;
    const origin = process.env.NEXT_PUBLIC_URL || "http://localhost:3100";
    const shareToken = shared && typeof share === "string" ? `${signedEnd}.${share.slice(-64)}` : undefined;
    const url = new URL(yearReviewPath(user, timestamp, shareToken), origin);
    const selected = user ? parseSection(params, yearReviewEnd(undefined)) : undefined;
    const suffix = selected ? "&" + sectionQuery(selected) : "";
    if (selected) url.search += suffix;
    const imageParams = new URLSearchParams(url.search);
    if (user) {
      const now = timestamp ? new Date(Math.min(Number(timestamp), Date.now())) : new Date();
      const anchor = shared ? yearReviewEnd(signedEnd) : yearReviewEnd(undefined, now);
      imageParams.set("end", anchor);
    }
    const imageUrl = (format: "farcaster" | "x") => {
      const image = new URL(`/api/og/year-in-review/${format}.png`, origin);
      image.search = imageParams.toString();
      return image.href;
    };
    const image = imageUrl("farcaster");
    const launchUrl = new URL(yearReviewPath(user, timestamp) + suffix, origin).toString();
    const description = selected
      ? sectionHeading(selected) + " · 2026 on Farcaster"
      : `${user ? "My" : "Your"} ${yearReviewYear} Farcaster stats, top post, most-used words and Magnificent Seven.`;
    const button = {
      title: selected ? "View this chapter" : "Check My Year in Review",
      action: { type: "launch_miniapp", name: "Faralytics", url: launchUrl, splashBackgroundColor: "#0d0b12" },
    };
    return {
      ...metadata,
      description,
      openGraph: {
        title: selected ? description : title,
        description,
        url,
        images: [{ url: image, width: 1200, height: 800 }],
      },
      twitter: {
        card: "summary_large_image",
        title: selected ? description : title,
        description,
        images: [imageUrl("x")],
      },
      other: {
        "fc:miniapp": JSON.stringify({ version: "1", imageUrl: image, button }),
        "fc:frame": JSON.stringify({
          version: "1",
          imageUrl: image,
          button: { ...button, action: { ...button.action, type: "launch_frame" } },
        }),
      },
    };
  } catch {
    return metadata;
  }
}

export default async function YearReviewPage({ searchParams }: PageProps) {
  const access = await yearReviewAccess();
  if (access === "hidden") notFound();
  const params = await searchParams;
  const { user: account, fid, error } = params;
  const user = account || fid;
  const initialUser = typeof user === "string" ? user.slice(0, 64) : "";
  if (access === "locked") {
    return (
      <main className="year-review-page">
        <section className="year-review-hero">
          <div className="year-review-fireworks">
            <YearReviewFireworks confetti={16} />
          </div>
          <p className="eyebrow">Faralytics · The New Year Edition</p>
          <h1>
            <span>{yearReviewYear}</span> in review
          </h1>
          <form className="year-review-password" action="/api/year-in-review" method="post">
            <label htmlFor="recap-password">Enter the preview password</label>
            <input type="hidden" name="user" value={initialUser} />
            <div>
              <input id="recap-password" type="password" name="password" autoComplete="current-password" required />
              <button className="button-primary" type="submit">
                Unlock recap
              </button>
            </div>
            {error === "password" && <p role="alert">That password didn’t match. Try again.</p>}
          </form>
        </section>
      </main>
    );
  }
  let selected;
  try {
    selected = initialUser ? parseSection(params, yearReviewEnd(undefined)) : undefined;
  } catch {
    notFound();
  }
  return (
    <YearReviewExplorer
      initialSection={selected}
      globalPosts={process.env.CAST_ENGAGEMENT_DAILY === "1"}
      initialUser={initialUser}
      previewOnly={!yearReviewCanMint()}
      draft={!yearReviewIsPublic()}
    />
  );
}
