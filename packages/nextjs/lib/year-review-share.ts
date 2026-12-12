import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { validFid } from "~~/lib/activity";
import { yearReviewPath } from "~~/lib/year-review";

function sign(user: string, end: string, ts: string) {
  const secret = process.env.YEAR_REVIEW_SHARE_SECRET;
  return secret
    ? createHmac("sha256", secret)
        .update(JSON.stringify(["year-review-preview-v1", user, end, ts]))
        .digest("hex")
    : null;
}

export function protectedYearReviewSharePath(user: string, end: string) {
  if (process.env.YEAR_REVIEW_ENABLED === "1" || !process.env.YEAR_REVIEW_PASSWORD) return undefined;
  const ts = String(Date.now());
  const token = sign(user, end, ts);
  return token ? yearReviewPath(user, ts, `${end}.${token}`) : null;
}

export function protectedYearReviewShareEnd(token: unknown, legacyEnd?: unknown) {
  if (typeof token !== "string") return undefined;
  if (/^\d{4}-\d{2}-\d{2}\.[0-9a-f]{64}$/.test(token)) return token.slice(0, 10);
  if (/^[0-9a-f]{64}$/.test(token) && typeof legacyEnd === "string") return legacyEnd;
  return undefined;
}

export function isProtectedYearReviewShare(user: unknown, end: string, ts: unknown, token: unknown) {
  if (
    typeof user !== "string" ||
    !validFid(user) ||
    typeof ts !== "string" ||
    !/^\d{13}$/.test(ts) ||
    typeof token !== "string" ||
    !/^(?:\d{4}-\d{2}-\d{2}\.)?[0-9a-f]{64}$/.test(token)
  )
    return false;
  if (token.includes(".") && protectedYearReviewShareEnd(token) !== end) return false;
  const expected = sign(user, end, ts);
  const signature = token.slice(-64);
  return !!expected && timingSafeEqual(Buffer.from(signature, "hex"), Buffer.from(expected, "hex"));
}
