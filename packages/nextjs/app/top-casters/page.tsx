import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { TopCastersExplorer } from "~~/components/TopCastersExplorer";
import { casterMetricOrder, casterPath, casterRange, casterSelection, casterTitle } from "~~/lib/top-casters";
import { loadTopCasters } from "~~/lib/top-casters-data";
import { readCasterShare } from "~~/lib/top-caster-shares";
import { InputError } from "~~/lib/activity";
import { reportServerError } from "~~/utils/reportServerError";

type PageProps = { searchParams: Promise<Record<string, string | string[] | undefined>> };
async function selectionFrom(searchParams: PageProps["searchParams"]) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(await searchParams))
    for (const item of Array.isArray(value) ? value : value === undefined ? [] : [value]) params.append(key, item);
  params.delete("end");
  try {
    return {
      selection: casterSelection(params),
      ts: params.get("ts") || undefined,
      share: params.get("share") || undefined,
    };
  } catch {
    notFound();
  }
}

export async function generateMetadata({ searchParams }: PageProps): Promise<Metadata> {
  const { selection, ts, share } = await selectionFrom(searchParams);
  const snapshot = share
    ? await readCasterShare(share, selection).catch((error) => {
        if (error instanceof InputError) notFound();
        reportServerError(error, "/top-casters/metadata");
        throw error;
      })
    : undefined;
  const imageSelection = snapshot?.selection ?? selection;
  const title = `${casterTitle(imageSelection.metric || casterMetricOrder[0], imageSelection.period)} — Faralytics`;
  const description = `Captured Farcaster activity rankings through ${casterRange(imageSelection).through} UTC${selection.user ? `, including FID ${selection.user}’s position` : ""}.`;
  const origin = process.env.NEXT_PUBLIC_URL || "http://localhost:3100";
  const path = casterPath(selection, ts, share);
  const url = `${origin}${path}`;
  const imageParams = new URLSearchParams(path.split("?")[1]);
  imageParams.set("end", imageSelection.end);
  const image = `${origin}/api/og/top-casters/farcaster.png?${imageParams}`;
  const embed = JSON.stringify({
    version: "1",
    imageUrl: image,
    button: {
      title: "View Top Casters",
      action: { type: "launch_miniapp", name: "Faralytics", url, splashBackgroundColor: "#0d0b12" },
    },
  });
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { title, description, url, images: [{ url: image, width: 1200, height: 800 }] },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [`${origin}/api/og/top-casters/x.png?${imageParams}`],
    },
    other: { "fc:miniapp": embed, "fc:frame": embed },
  };
}

export default async function TopCastersPage({ searchParams }: PageProps) {
  const { selection } = await selectionFrom(searchParams);
  let data;
  let errorMessage;
  try {
    data = await loadTopCasters(selection);
  } catch (error) {
    reportServerError(error, "/top-casters");
    errorMessage = "Could not load Top Casters. Please try again.";
  }
  return (
    <TopCastersExplorer
      key={`${casterPath(selection)}:${selection.end}`}
      selection={selection}
      initialData={data}
      initialError={errorMessage}
    />
  );
}
