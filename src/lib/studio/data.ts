import "server-only";
import { pool } from "@/lib/auth/server";
import type { Agent, Channel, Clip, Job, RoomMessage, Video } from "./types";

const iso = (d: Date | null) => (d ? new Date(d).toISOString() : null);

export async function loadStudio(): Promise<{ channels: Channel[]; videos: Video[]; jobs: Job[]; worker: { lastSeen: string | null; detail: string } | null }> {
  const [c, v, j, w] = await Promise.all([
    pool.query("select data from studio_channel order by sort, id"),
    pool.query("select * from studio_video where status <> 'gone' order by updated_at desc"),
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
        fileUrl: r.file_url ?? undefined,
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
    messages: m.rows.map((r): RoomMessage => ({ id: r.id, ts: iso(r.ts)!, from: r.sender, to: r.recipient, body: r.body, source: r.source, delivered: r.delivered })),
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
