"use server";
import { headers } from "next/headers";
import { randomUUID } from "node:crypto";
import { auth, ensureDb, pool } from "@/lib/auth/server";
import { isOwner } from "@/lib/auth/steps";
import { loadClips, loadStudio, loadTeam } from "./data";
import type { VideoStatus } from "./types";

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
export async function sendToAgent(to: string, body: string) {
  await requireOwner();
  const text = body.trim().slice(0, 4000);
  if (!text) return;
  const recipient = /^[a-z0-9-]{1,40}$/.test(to) ? to : "team";
  await pool.query(
    "insert into studio_message (id, sender, recipient, body, source, delivered) values ($1, 'ashish', $2, $3, 'dashboard', false)",
    [`d-${randomUUID()}`, recipient, text],
  );
}
