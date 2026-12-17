import { NextResponse } from "next/server";
import { ensureDb, pool } from "@/lib/auth/server";
import { cleanLyrics, cleanSettings } from "@/lib/studio/data";
import { workerAuthorized } from "@/lib/studio/worker-auth";

/**
 * POST /api/worker/edit  { clipId, youtubeId, name, settings, lyricSlots?: { pos, tint?, lines: [{ start, end }] } }
 * The Mac lines up a finished reel's song in the Editor (YouTube link only, never the audio file).
 * Same Bearer WORKER_TOKEN. Never overwrites an edit Ashish made or changed by hand:
 * it only writes when the clip has no edit yet, or the current one was also set by the worker.
 */
export const dynamic = "force-dynamic";

const s = (v: unknown, n: number) => (typeof v === "string" ? v.trim().slice(0, n) : "");

export async function POST(req: Request) {
  if (!workerAuthorized(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  await ensureDb();
  let b: Record<string, unknown>;
  try {
    b = await req.json();
  } catch {
    return NextResponse.json({ error: "bad json" }, { status: 400 });
  }
  const clipId = s(b.clipId, 300);
  const yt = s(b.youtubeId, 20);
  if (!clipId || !/^[A-Za-z0-9_-]{11}$/.test(yt)) return NextResponse.json({ error: "need clipId and an 11-char youtubeId" }, { status: 400 });
  const trackId = `yt-${yt}`;
  await pool.query(
    `insert into studio_track (id, name, pathname, size, duration, youtube_id) values ($1, $2, '', 0, null, $3)
     on conflict (id) do update set name = coalesce(nullif($2, ''), studio_track.name)`,
    [trackId, s(b.name, 120) || "YouTube song", yt],
  );
  const r = await pool.query(
    `insert into studio_edit (clip_id, track_id, settings, set_by, updated_at) values ($1, $2, $3, 'worker', now())
     on conflict (clip_id) do update set track_id = $2, settings = $3, set_by = 'worker', updated_at = now()
     where studio_edit.set_by = 'worker'`,
    [clipId, trackId, JSON.stringify(cleanSettings(b.settings))],
  );
  // Optional pre-timed lyric slots: timing only, never words (Ashish pastes those in the Editor).
  // Set only when the clip has no lyric lines yet, so nothing he typed is ever replaced.
  let slots = false;
  if (b.lyricSlots && typeof b.lyricSlots === "object") {
    const raw = b.lyricSlots as { pos?: unknown; tint?: unknown; lines?: unknown };
    const lines = (Array.isArray(raw.lines) ? raw.lines : []).map((l) => ({ ...(l as object), top: "", bottom: "" }));
    const ly = cleanLyrics({ pos: raw.pos, tint: raw.tint, lines });
    if (ly.lines.length) {
      const q = await pool.query(
        `update studio_edit set lyrics = $2, updated_at = now()
         where clip_id = $1 and coalesce(jsonb_array_length(lyrics->'lines'), 0) = 0`,
        [clipId, JSON.stringify(ly)],
      );
      slots = q.rowCount === 1;
    }
  }
  return NextResponse.json({ ok: true, applied: r.rowCount === 1, slots, trackId });
}
