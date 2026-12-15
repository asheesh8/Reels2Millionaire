import { get } from "@vercel/blob";
import { workerAuthorized } from "@/lib/studio/worker-auth";

/** Lets the Mac download a song from the music library to render an export. */
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: Request) {
  if (!workerAuthorized(req)) return new Response("unauthorized", { status: 401 });
  const p = new URL(req.url).searchParams.get("p") ?? "";
  if (!p.startsWith("studio/music/") || p.includes("..")) return new Response("Bad path", { status: 400 });
  const r = await get(p, { access: "private" });
  if (!r || r.statusCode !== 200) return new Response("Not found", { status: 404 });
  return new Response(r.stream, { headers: { "Content-Type": r.blob.contentType, "Content-Length": String(r.blob.size) } });
}
