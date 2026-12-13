import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PeakHoursExplorer } from "~~/components/PeakHoursExplorer";
import { peakParams, peakPeriodLabel, peakSelection, peakTypes } from "~~/lib/peak-hours";
import "~~/styles/peak-hours.css";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };
async function readPage({ searchParams }: Props) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(await searchParams)) if (typeof value === "string") params.set(key, value);
  try {
    return { selection: peakSelection(params), anchored: params.has("end") };
  } catch {
    notFound();
  }
}
export async function generateMetadata(props: Props): Promise<Metadata> {
  const { selection } = await readPage(props);
  const origin = process.env.NEXT_PUBLIC_URL || "http://localhost:3100";
  const params = peakParams(selection);
  const url = origin + "/peak-hours?" + params;
  const image = origin + "/api/og/peak-hours/farcaster.png?" + params;
  const title = `Peak Hours · ${peakTypes[selection.type]} · ${peakPeriodLabel(selection.period)} — Faralytics`;
  const description = `Explore Farcaster activity by weekday and hour${selection.user ? " for " + selection.user : ""} through ${selection.end} UTC.`;
  const embed = JSON.stringify({
    version: "1",
    imageUrl: image,
    button: {
      title: "Explore Peak Hours",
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
      images: [origin + "/api/og/peak-hours/x.png?" + params],
    },
    other: { "fc:miniapp": embed, "fc:frame": embed },
  };
}
export default async function PeakHoursPage(props: Props) {
  const { selection, anchored } = await readPage(props);
  return <PeakHoursExplorer key={peakParams(selection)} initial={selection} anchored={anchored} />;
}
