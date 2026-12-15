import "server-only";
import { timingSafeEqual } from "node:crypto";

/** True when the request carries the Mac's WORKER_TOKEN. */
export function workerAuthorized(req: Request) {
  const want = process.env.WORKER_TOKEN ?? "";
  const got = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (want.length < 32 || got.length !== want.length) return false;
  return timingSafeEqual(Buffer.from(got), Buffer.from(want));
}
