import { NextResponse } from "next/server";
import { put } from "@vercel/blob";
import { ensureDb, pool } from "@/lib/auth/server";
import { workerAuthorized } from "@/lib/studio/worker-auth";

/**
 * The Mac uploads a small web copy of each new clip or finished video here
 * (one file per request, under Vercel's 4.5 MB body limit). It is stored in the
 * private Blob store and listed on the Clips page.
 */
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const KINDS = new Set(["clip", "video"]);
const SOURCES = new Set(["mac", "kaggle", "hybrid", "veo", "codex", "edit", "other"]);

export async function POST(req: Request) {
  if (!workerAuthorized(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (!process.env.BLOB_READ_WRITE_TOKEN) return NextResponse.json({ error: "storage not set up" }, { status: 503 });
  const q = new URL(req.url).searchParams;
  const id = q.get("id") ?? "";
  // Paths look like full-video-01/hybrid/shot02_new.mp4: letters, numbers, - _ . and /
  const posterFor = q.get("poster_for");
  const ok = (v: string, ext: string) => new RegExp(`^[A-Za-z0-9][A-Za-z0-9_\\-./]{0,200}\\.${ext}$`).test(v) && !v.includes("..");
  if (!ok(id, posterFor ? "jpg" : "mp4") || (posterFor && !ok(posterFor, "mp4"))) return NextResponse.json({ error: "bad id" }, { status: 400 });
  const body = await req.arrayBuffer();
  if (!body.byteLength || body.byteLength > 4_400_000) return NextResponse.json({ error: "file too big" }, { status: 413 });

  await ensureDb();
  // A still for a clip that's already uploaded.
  if (posterFor) {
    const still = await put(`studio/${id}`, body, { access: "private", contentType: "image/jpeg", allowOverwrite: true, addRandomSuffix: false });
    const r = await pool.query("update studio_clip set poster = $2 where id = $1", [posterFor, still.pathname]);
    return NextResponse.json({ ok: true, matched: r.rowCount });
  }
  const blob = await put(`studio/${id}`, body, { access: "private", contentType: "video/mp4", allowOverwrite: true, addRandomSuffix: false });
  const num = (k: string) => {
    const n = Number(q.get(k));
    return Number.isFinite(n) && n > 0 ? n : null;
  };
  const kind = KINDS.has(q.get("kind") ?? "") ? q.get("kind") : "clip";
  const source = SOURCES.has(q.get("source") ?? "") ? q.get("source") : "other";
  const job = (q.get("job") ?? id.split("/")[0]).slice(0, 80);
  const rendered = q.get("rendered") && !Number.isNaN(Date.parse(q.get("rendered")!)) ? q.get("rendered") : new Date().toISOString();
  await pool.query(
    `insert into studio_clip (id, job_id, shot, kind, source, label, pathname, size, duration, fps, width, height, rendered_at, uploaded_at)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,now())
     on conflict (id) do update set job_id=$2, shot=$3, kind=$4, source=$5, label=$6, pathname=$7, size=$8, duration=$9, fps=$10, width=$11, height=$12, rendered_at=$13, uploaded_at=now()`,
    [id, job, (q.get("shot") ?? "").slice(0, 20) || null, kind, source, (q.get("label") ?? "").slice(0, 120), blob.pathname, body.byteLength, num("duration"), num("fps"), num("width"), num("height"), rendered],
  );
  if (kind === "video") {
    await pool.query("update studio_video set file_url = $2, updated_at = now() where id = $1", [job, `/api/media?p=${encodeURIComponent(blob.pathname)}`]);
  } else if (id === `${job}/${job}.mp4` || id === `${job}/final.mp4`) {
    // The job's cut was sent as a draft: take it back out of the review queue.
    await pool.query("update studio_video set file_url = null, updated_at = now() where id = $1 and file_url = $2", [job, `/api/media?p=${encodeURIComponent(blob.pathname)}`]);
  }
  return NextResponse.json({ ok: true });
}
