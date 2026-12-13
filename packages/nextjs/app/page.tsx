import type { Metadata } from "next";
import { ActivityExplorer } from "~~/components/ActivityExplorer";
import { validFid, getRange } from "~~/lib/activity";
const origin = process.env.NEXT_PUBLIC_URL || "http://localhost:3100";
const defaults: Metadata = {
  alternates: { canonical: `${origin}/` },
  openGraph: {
    url: `${origin}/`,
    title: "Faralytics",
    description: "Your year, one purple square at a time.",
    images: [{ url: `${origin}/og/faralytics-farcaster-v15.png`, width: 1200, height: 800 }],
  },
  twitter: { card: "summary_large_image", images: [`${origin}/og/faralytics-x-v15.png`] },
  other: {
    "fc:miniapp": JSON.stringify({
      version: "1",
      imageUrl: `${origin}/og/faralytics-farcaster-v15.png`,
      button: {
        title: "Check My Faralytics",
        action: { type: "launch_miniapp", name: "Faralytics", url: `${origin}/`, splashBackgroundColor: "#0d0b12" },
      },
    }),
  },
};
export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<Metadata> {
  const { user, period, end, compare } = await searchParams;
  if (typeof user !== "string" || !validFid(user)) return defaults;
  const selected = typeof period === "string" ? period : "365";
  let anchor: string;
  try {
    anchor = getRange(selected, typeof end === "string" ? end : undefined).anchor;
  } catch {
    return defaults;
  }
  const params = new URLSearchParams({ fid: user, period: selected, end: anchor });
  if (typeof compare === "string" && validFid(compare) && compare !== user) params.set("compare", compare);
  const image = `${origin}/api/og/farcaster.png?${params}`;
  params.delete("fid");
  const url = `${origin}/share/${user}?${params}`;
  return {
    alternates: { canonical: url },
    openGraph: { url, title: "Faralytics", images: [{ url: image, width: 1200, height: 800 }] },
    twitter: { card: "summary_large_image", images: [image.replace("/farcaster.png", "/x.png")] },
    other: {
      "fc:miniapp": JSON.stringify({
        version: "1",
        imageUrl: image,
        button: {
          title: "Explore activity",
          action: { type: "launch_miniapp", name: "Faralytics", url, splashBackgroundColor: "#0d0b12" },
        },
      }),
    },
  };
}
export default async function Home({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  return (
    <ActivityExplorer
      initialCompareUser={typeof params.compare === "string" ? params.compare : undefined}
      initialUser={typeof params.user === "string" ? params.user : undefined}
      initialPeriod={typeof params.period === "string" ? params.period : undefined}
      initialEnd={typeof params.end === "string" ? params.end : undefined}
    />
  );
}
