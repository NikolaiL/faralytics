import { InputError, validFid, type Profile } from "./activity.ts";
import { yearReviewEnd, yearReviewStart, type YearReview } from "./year-review.ts";

export const connectionKinds = [
  "followed",
  "unfollowed",
  "followedYou",
  "unfollowedYou",
] as const satisfies readonly (keyof YearReview["follows"])[];
export type ConnectionKind = (typeof connectionKinds)[number];
export type ConnectionPage = {
  people: { profile: Profile; timestamp: string }[];
  next: string | null;
};
export const connectionPageSize = 30;

export function connectionSelection(params: URLSearchParams) {
  const fid = params.get("fid") ?? "";
  const kind = connectionKinds.find((key) => key === params.get("kind"));
  if (!validFid(fid) || !kind) throw new InputError("Choose an account and a connection type.");
  const end = yearReviewEnd(params.get("end"));
  const before = params.get("before");
  const match = before?.match(/^(\d{10}):(\d{1,20})$/);
  if (
    before !== null &&
    (!match ||
      !validFid(match[2]) ||
      Number(match[1]) * 1000 < Date.parse(yearReviewStart) ||
      Number(match[1]) * 1000 >= Date.parse(end) + 86400000)
  )
    throw new InputError("Invalid connection cursor.");
  return { fid, kind, end, before: match ? { ts: match[1], peer: match[2] } : null };
}
