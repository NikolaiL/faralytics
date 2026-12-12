import "server-only";
import { trustedAvatarUrl } from "~~/lib/avatar-url";
import type { Channel } from "~~/lib/year-review-channels";

// The directory exceeds Next's per-entry fetch cache limit. Keep only the fields we use,
// sharing one in-flight download and a one-day index per warm server instance.
let directory: { expires: number; index: Map<string, Channel> } | undefined;
let loading: Promise<Map<string, Channel>> | undefined;

async function downloadDirectory() {
  const response = await fetch("https://api.farcaster.xyz/v2/all-channels", {
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(6000),
  });
  if (!response.ok || !response.body) throw new Error("Channel directory unavailable.");
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > 16_000_000) {
      await reader.cancel();
      throw new Error("Channel directory too large.");
    }
    chunks.push(value);
  }
  const entries = JSON.parse(Buffer.concat(chunks).toString("utf8"))?.result?.channels;
  const index = new Map<string, Channel>();
  if (Array.isArray(entries))
    for (const item of entries) {
      if (
        typeof item?.url !== "string" ||
        !item.url ||
        typeof item.id !== "string" ||
        !/^[a-z0-9-]{1,64}$/i.test(item.id)
      )
        continue;
      index.set(item.url, {
        id: item.id,
        imageUrl: typeof item.imageUrl === "string" ? trustedAvatarUrl(item.imageUrl) : null,
      });
    }
  if (!index.size) throw new Error("Channel directory empty.");
  directory = { expires: Date.now() + 86_400_000, index };
  return index;
}

export function channelDirectory() {
  if (directory && directory.expires > Date.now()) return directory.index;
  loading ??= downloadDirectory().finally(() => {
    loading = undefined;
  });
  return loading;
}
