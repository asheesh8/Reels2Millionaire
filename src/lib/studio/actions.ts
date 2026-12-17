"use server";
import { headers } from "next/headers";
import { after } from "next/server";
import { answerInRoom } from "./room";
import { randomUUID } from "node:crypto";
import { auth, ensureDb, pool } from "@/lib/auth/server";
import { isOwner } from "@/lib/auth/steps";
import { del, head } from "@vercel/blob";
import { cleanLyrics, cleanSettings, loadClips, loadEdit, loadExports, loadStudio, loadTeam, loadTracks } from "./data";
import type { Export, Track, VideoStatus } from "./types";
import { timedLyrics } from "./types";

async function requireOwner() {
  await ensureDb();
  const s = await auth.api.getSession({ headers: await headers() });
  const u = s?.user as { email?: string; twoFactorEnabled?: boolean } | undefined;
  if (!u || !isOwner(u.email) || !u.twoFactorEnabled) throw new Error("Not signed in");
}

export async function getStudio() {
  await requireOwner();
  return loadStudio();
}

export async function getClips() {
  await requireOwner();
  return loadClips();
}

export async function getTeam() {
  await requireOwner();
  return loadTeam();
}

const STATUSES: VideoStatus[] = ["review", "approved", "redo", "posted"];

export async function saveVideos(changes: { id: string; status: VideoStatus; slot: string | null }[]) {
  await requireOwner();
  for (const c of changes.slice(0, 50)) {
    if (!STATUSES.includes(c.status)) continue;
    const slot = c.slot && /^\d{4}-\d{2}-\d{2}$/.test(c.slot) ? c.slot : null;
    await pool.query("update studio_video set status = $2, slot = $3, updated_at = now() where id = $1", [c.id, c.status, slot]);
  }
}

export async function saveJobOrder(ids: string[]) {
  await requireOwner();
  for (const [i, id] of ids.slice(0, 200).entries()) await pool.query("update studio_job set sort = $2 where id = $1", [id, i]);
}

/** A message from Ashish to one agent (or the whole team). The Mac picks it up on its next sync. */
/** Ashish writes in the room (or taps an option on a message: `choice`). Quick answers follow in the background. */
export async function sendToAgent(to: string, body: string, choice?: { messageId: string }) {
  await requireOwner();
  const text = body.trim().slice(0, 4000);
  if (!text) return;
  const recipient = /^[a-z0-9-]{1,40}$/.test(to) ? to : "team";
  const id = `d-${randomUUID()}`;
  await pool.query(
    "insert into studio_message (id, sender, recipient, body, source, delivered, reply_to) values ($1, 'ashish', $2, $3, 'dashboard', false, $4)",
    [id, recipient, text, choice?.messageId ?? null],
  );
  if (choice) await pool.query("update studio_message set chosen = $2 where id = $1", [choice.messageId, text]);
  after(() => answerInRoom(id).catch((e) => console.error("room", e)));
}

// ------------------------------------------------------------------ music + editor

export async function getTracks() {
  await requireOwner();
  return loadTracks();
}

/** Called after the browser uploads a song straight to private storage. */
export async function addTrack(pathname: string, name: string, duration: number | null) {
  await requireOwner();
  if (!pathname.startsWith("studio/music/") || pathname.includes("..")) throw new Error("Bad path");
  const b = await head(pathname);
  const id = randomUUID();
  await pool.query("insert into studio_track (id, name, pathname, size, duration) values ($1,$2,$3,$4,$5)", [
    id,
    name.replace(/\.[a-z0-9]+$/i, "").slice(0, 120) || "Untitled",
    pathname,
    b.size,
    duration && Number.isFinite(duration) ? duration : null,
  ]);
  return loadTracks();
}

/** Pulls the video id out of any YouTube / YouTube Music link. */
function youtubeId(link: string) {
  try {
    const u = new URL(link.trim());
    const host = u.hostname.replace(/^(www|m|music)\./, "");
    let id = "";
    if (host === "youtu.be") id = u.pathname.slice(1);
    else if (host === "youtube.com" || host === "youtube-nocookie.com") id = u.searchParams.get("v") ?? u.pathname.match(/^\/(?:shorts|embed|live)\/([^/?]+)/)?.[1] ?? "";
    return /^[\w-]{11}$/.test(id) ? id : null;
  } catch {
    return null;
  }
}

/** Adds a YouTube song by link (title from YouTube's public oEmbed). Nothing is downloaded. */
export async function addYouTube(link: string): Promise<{ tracks?: Track[]; error?: string }> {
  await requireOwner();
  const id = youtubeId(link);
  if (!id) return { error: "That doesn't look like a YouTube link" };
  let name = "YouTube song";
  try {
    const r = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${id}`)}`, { signal: AbortSignal.timeout(5000) });
    if (r.ok) name = String((await r.json()).title ?? name).slice(0, 120);
    else if (r.status === 401 || r.status === 403) throw new Error("That video can't be played outside YouTube");
    else if (r.status === 404 || r.status === 400) throw new Error("Couldn't find that video");
  } catch (e) {
    if ((e as Error).message.startsWith("That") || (e as Error).message.startsWith("Couldn't")) return { error: (e as Error).message };
  }
  await pool.query("insert into studio_track (id, name, pathname, size, duration, youtube_id) values ($1,$2,'',0,null,$3)", [randomUUID(), name, id]);
  return { tracks: await loadTracks() };
}

export async function renameTrack(id: string, name: string) {
  await requireOwner();
  await pool.query("update studio_track set name = $2 where id = $1", [id, name.trim().slice(0, 120) || "Untitled"]);
  return loadTracks();
}

export async function deleteTrack(id: string) {
  await requireOwner();
  const r = await pool.query("delete from studio_track where id = $1 returning pathname", [id]);
  if (r.rows[0]?.pathname) await del(r.rows[0].pathname).catch(() => {});
  await pool.query("update studio_edit set track_id = null where track_id = $1", [id]);
  return loadTracks();
}

export async function getEditor(clipId: string) {
  await requireOwner();
  const [edit, exports] = await Promise.all([loadEdit(clipId), loadExports(clipId)]);
  return { edit, exports };
}

export async function saveEdit(clipId: string, trackId: string | null, settings: unknown) {
  await requireOwner();
  await pool.query(
    `insert into studio_edit (clip_id, track_id, settings, set_by, updated_at) values ($1,$2,$3,'ashish',now())
     on conflict (clip_id) do update set track_id=$2, settings=$3, set_by='ashish', updated_at=now()`,
    [clipId.slice(0, 300), trackId, JSON.stringify(cleanSettings(settings))],
  );
}

/**
 * Saves the lyric lines Ashish pasted and timed for a clip. A new edit row starts with set_by 'worker'
 * because set_by only describes who chose the song: adding lyrics first must not block the auto song.
 */
export async function saveLyrics(clipId: string, lyrics: unknown) {
  await requireOwner();
  await pool.query(
    `insert into studio_edit (clip_id, track_id, settings, lyrics, set_by, updated_at) values ($1, null, '{}', $2, 'worker', now())
     on conflict (clip_id) do update set lyrics = $2, updated_at = now()`,
    [clipId.slice(0, 300), JSON.stringify(cleanLyrics(lyrics))],
  );
}

/** Queues a render on the Mac, which has the full quality video. */
export async function requestExport(clipId: string, withMusic: boolean, withLyrics = false): Promise<{ exports?: Export[]; error?: string }> {
  await requireOwner();
  const e = await loadEdit(clipId);
  const timed = timedLyrics(e.lyrics.lines).filter((l) => l.top || l.bottom);
  if (withLyrics && !timed.length) return { error: "Time at least one lyric line first (play the video and tap)." };
  if (withMusic && !e.trackId) return { error: "Pick a song first" };
  if (withMusic) {
    const t = (await pool.query("select youtube_id from studio_track where id = $1", [e.trackId])).rows[0];
    if (t?.youtube_id) return { error: "YouTube songs are just for lining up. Export without music and add the song in TikTok or IG." };
  }
  const lines = timed.map((l) => ({ top: l.top, bottom: l.bottom, start: l.start, end: l.end }));
  await pool.query("insert into studio_export (id, clip_id, with_music, track_id, settings, lyrics) values ($1,$2,$3,$4,$5,$6)", [
    randomUUID(),
    clipId,
    withMusic,
    withMusic ? e.trackId : null,
    JSON.stringify(e.settings),
    withLyrics ? JSON.stringify({ pos: e.lyrics.pos, tint: e.lyrics.tint, lines }) : null,
  ]);
  return { exports: await loadExports(clipId) };
}

export async function getExports(clipId: string) {
  await requireOwner();
  return loadExports(clipId);
}
