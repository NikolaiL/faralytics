import "server-only";
import { unstable_cache } from "next/cache";
import { gzipSync, gunzipSync } from "node:zlib";
import { reportServerError } from "~~/utils/reportServerError";
import { trustedAvatarUrl } from "~~/lib/avatar-url";
import type { Channel } from "~~/lib/year-review-channels";

// Share a compact, validated directory across instances. The raw response is
// too large for the fetch cache. Keep a decoded index for local reuse.
let directory: { expires: number; index: Map<string, Channel> } | undefined;
let loading: Promise<Map<string, Channel>> | undefined;

async function downloadDirectory() {
  const response = await fetch("https://api.farcaster.xyz/v2/all-channels", {
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(9500),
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
  return gzipSync(JSON.stringify([...index])).toString("base64");
}

const readDirectory = unstable_cache(downloadDirectory, ["year-review-directory-v1"], { revalidate: 86400 });

async function refreshDirectory() {
  try {
    const packed = await readDirectory();
    const entries: [string, Channel][] = JSON.parse(
      gunzipSync(Buffer.from(packed, "base64"), { maxOutputLength: 16_000_000 }).toString("utf8"),
    );
    const index = new Map(entries);
    // Check for a refreshed shared entry without downloading the upstream feed again.
    directory = { expires: Date.now() + 900_000, index };
    return index;
  } catch (error) {
    reportServerError(error, "/api/year-in-review/channel-directory");
    if (!directory) throw error;
    directory.expires = Date.now() + 60_000;
    return directory.index;
  }
}

export function channelDirectory() {
  if (directory && directory.expires > Date.now()) return directory.index;
  loading ??= refreshDirectory().finally(() => {
    loading = undefined;
  });
  return loading;
}
