import { headers } from "next/headers";
import { get } from "@vercel/blob";
import { auth, ensureDb } from "@/lib/auth/server";
import { isOwner } from "@/lib/auth/steps";

/**
 * Streams a private clip to the signed-in owner only.
 * Passes byte ranges through, so a plain <video> plays and seeks in Safari too (Safari needs 206 answers).
 */
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  await ensureDb();
  const s = await auth.api.getSession({ headers: await headers() });
  const u = s?.user as { email?: string; twoFactorEnabled?: boolean } | undefined;
  if (!u || !isOwner(u.email) || !u.twoFactorEnabled) return new Response("Not signed in", { status: 401 });
  const q = new URL(req.url).searchParams;
  const p = q.get("p") ?? "";
  if (!p.startsWith("studio/") || p.includes("..")) return new Response("Bad path", { status: 400 });
  const range = req.headers.get("range");
  const wantRange = !!range && /^bytes=\d*-\d*$/.test(range);
  const r = await get(p, {
    access: "private",
    ifNoneMatch: wantRange ? undefined : (req.headers.get("if-none-match") ?? undefined),
    headers: wantRange ? { Range: range! } : undefined,
  });
  if (!r) return new Response("Not found", { status: 404 });
  if (r.statusCode === 304) return new Response(null, { status: 304, headers: { ETag: r.blob.etag, "Cache-Control": "private, no-cache" } });
  const name = p.split("/").pop()!.replace(/[^\w\-. ]/g, "_");
  const contentRange = r.headers.get("content-range");
  const partial = wantRange && !!contentRange;
  return new Response(r.stream, {
    status: partial ? 206 : 200,
    headers: {
      ...(q.get("dl") ? { "Content-Disposition": `attachment; filename="${name}"` } : {}),
      ...(partial ? { "Content-Range": contentRange! } : {}),
      "Accept-Ranges": "bytes",
      "Content-Type": r.blob.contentType,
      "Content-Length": String(r.blob.size),
      "X-Content-Type-Options": "nosniff",
      ETag: r.blob.etag,
      "Cache-Control": "private, no-cache",
    },
  });
}
