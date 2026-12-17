import "server-only";
import { pool } from "@/lib/auth/server";
import { DEFAULT_MUSIC } from "./types";
import type { Agent, Channel, Clip, Edit, Export, Job, LyricLine, Lyrics, MusicSettings, RoomMessage, Track, Video } from "./types";

const iso = (d: Date | null) => (d ? new Date(d).toISOString() : null);

export async function loadStudio(): Promise<{ channels: Channel[]; videos: Video[]; jobs: Job[]; worker: { lastSeen: string | null; detail: string } | null }> {
  const [c, v, j, w] = await Promise.all([
    pool.query("select data from studio_channel order by sort, id"),
    // The finished cut's web copy is matched from the clips too: the upload can arrive before the video row,
    // and then its file_url was never filled in.
    pool.query(
      `select v.*, c.id as clip_id, c.pathname as clip_path, c.poster as clip_poster
       from studio_video v
       left join lateral (
         select id, pathname, poster from studio_clip
         where job_id = v.id and kind = 'video' and id not like '%/exports/%'
         order by rendered_at desc limit 1
       ) c on true
       where v.status <> 'gone' order by v.updated_at desc`,
    ),
    pool.query("select * from studio_job order by sort, updated_at"),
    pool.query("select detail, last_seen from studio_agent where id = 'mac'"),
  ]);
  return {
    worker: w.rows[0] ? { lastSeen: iso(w.rows[0].last_seen), detail: w.rows[0].detail } : null,
    channels: c.rows.map((r) => r.data as Channel),
    videos: v.rows.map(
      (r): Video => ({
        id: r.id,
        channelId: r.channel_id,
        title: r.title,
        episode: r.episode,
        length: r.length,
        caption: r.caption,
        hashtags: r.hashtags,
        platforms: r.platforms,
        status: r.status,
        slot: r.slot,
        readyAt: r.ready_at,
        fileUrl: r.clip_path ? media(r.clip_path) : (r.file_url ?? undefined),
        poster: r.clip_poster ? media(r.clip_poster) : undefined,
        clipId: r.clip_id ?? undefined,
        tint: ["oklch(0.6 0.14 275)", "oklch(0.38 0.12 300)"],
      }),
    ),
    jobs: j.rows.map((r): Job => ({ id: r.id, channelId: r.channel_id, title: r.title, stages: r.stages, note: r.note ?? undefined })),
  };
}

export async function loadTeam(): Promise<{ agents: Agent[]; messages: RoomMessage[] }> {
  const [a, m] = await Promise.all([
    pool.query("select * from studio_agent order by sort, name"),
    pool.query("select * from (select * from studio_message order by ts desc limit 300) t order by ts asc"),
  ]);
  return {
    agents: a.rows.map((r): Agent => ({ id: r.id, name: r.name, role: r.role, status: r.status, detail: r.detail, lastSeen: iso(r.last_seen) })),
    messages: m.rows.map(toRoomMessage),
  };
}

export async function loadClips(): Promise<Clip[]> {
  const r = await pool.query("select * from studio_clip order by rendered_at desc limit 400");
  return r.rows.map(
    (c): Clip => ({
      id: c.id,
      jobId: c.job_id,
      shot: c.shot,
      kind: c.kind === "video" ? "video" : "clip",
      source: c.source,
      label: c.label,
      src: `/api/media?p=${encodeURIComponent(c.pathname)}`,
      poster: c.poster ? `/api/media?p=${encodeURIComponent(c.poster)}` : null,
      width: c.width,
      height: c.height,
      size: c.size,
      duration: c.duration,
      fps: c.fps,
      renderedAt: iso(c.rendered_at)!,
    }),
  );
}

export const media = (pathname: string) => `/api/media?p=${encodeURIComponent(pathname)}`;

export async function loadTracks(): Promise<Track[]> {
  const r = await pool.query("select * from studio_track order by created_at desc");
  return r.rows.map((t): Track => ({ id: t.id, name: t.name, src: t.pathname ? media(t.pathname) : "", size: t.size, duration: t.duration, createdAt: iso(t.created_at)!, youtubeId: t.youtube_id ?? null }));
}

/** Keeps every number sane whatever was saved. */
export function cleanSettings(raw: unknown): MusicSettings {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const n = (k: keyof MusicSettings, lo: number, hi: number) => {
    const v = Number(o[k]);
    return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : (DEFAULT_MUSIC[k] as number);
  };
  const out = Number(o.musicOut);
  return {
    songAt0: n("songAt0", -3600, 3600),
    musicIn: n("musicIn", 0, 3600),
    musicOut: o.musicOut == null || !Number.isFinite(out) ? null : Math.max(0, Math.min(3600, out)),
    volume: n("volume", 0, 2),
    fadeIn: n("fadeIn", 0, 30),
    fadeOut: n("fadeOut", 0, 30),
  };
}

/** Pasted lyric lines, trimmed and capped. Never filled in by the studio: only what Ashish pastes. */
export function cleanLyrics(raw: unknown): Lyrics {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const time = (v: unknown) => {
    const n = Number(v);
    return v == null || v === "" || !Number.isFinite(n) ? null : Math.round(Math.max(0, Math.min(3600, n)) * 100) / 100;
  };
  const lines = (Array.isArray(o.lines) ? o.lines : []).slice(0, 120).flatMap((l): LyricLine[] => {
    if (!l || typeof l !== "object") return [];
    const x = l as Record<string, unknown>;
    const top = typeof x.top === "string" ? x.top.trim().slice(0, 200) : "";
    const bottom = typeof x.bottom === "string" ? x.bottom.trim().slice(0, 200) : "";
    const start = time(x.start);
    if (!top && !bottom && start == null) return []; // an empty line is kept only as a pre-timed slot
    const id = typeof x.id === "string" && /^[\w-]{1,40}$/.test(x.id) ? x.id : Math.random().toString(36).slice(2, 10);
    return [{ id, top, bottom, start, end: time(x.end) }];
  });
  const tint = Array.isArray(o.tint) && o.tint.length === 3 && o.tint.every((v) => Number.isFinite(Number(v)))
    ? (o.tint.map((v) => Math.max(0, Math.min(255, Math.round(Number(v))))) as [number, number, number]) : undefined;
  return { pos: o.pos === "low" ? "low" : "high", lines, ...(tint ? { tint } : {}) };
}

export async function loadEdit(clipId: string): Promise<Edit> {
  const r = await pool.query("select * from studio_edit where clip_id = $1", [clipId]);
  const e = r.rows[0];
  return { clipId, trackId: e?.track_id ?? null, settings: cleanSettings(e?.settings), lyrics: cleanLyrics(e?.lyrics) };
}

export async function loadExports(clipId: string): Promise<Export[]> {
  const r = await pool.query("select * from studio_export where clip_id = $1 order by created_at desc limit 20", [clipId]);
  return r.rows.map((x): Export => ({ id: x.id, clipId: x.clip_id, withMusic: x.with_music, withLyrics: Array.isArray(x.lyrics?.lines) && x.lyrics.lines.length > 0, trackId: x.track_id, status: x.status, result: x.result, error: x.error, createdAt: iso(x.created_at)! }));
}

export function opts(raw: unknown): { label: string; value: string }[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((o) => (typeof o === "string" ? { label: o, value: o } : o && typeof o === "object" ? { label: String((o as { label?: unknown }).label ?? ""), value: String((o as { value?: unknown }).value ?? (o as { label?: unknown }).label ?? "") } : null))
    .filter((o): o is { label: string; value: string } => !!o && !!o.label.trim())
    .map((o) => ({ label: o.label.slice(0, 60), value: (o.value || o.label).slice(0, 500) }))
    .slice(0, 4);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function toRoomMessage(r: any): RoomMessage {
  return { id: r.id, ts: iso(r.ts)!, from: r.sender, to: r.recipient, body: r.body, source: r.source, delivered: r.delivered, options: opts(r.options), replyTo: r.reply_to ?? null, chosen: r.chosen ?? null };
}
