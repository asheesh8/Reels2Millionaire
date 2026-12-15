import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { ensureDb, pool } from "@/lib/auth/server";
import { opts } from "@/lib/studio/data";
import { workerAuthorized } from "@/lib/studio/worker-auth";

/**
 * The Team room for cloud agents (same Bearer WORKER_TOKEN as the Mac).
 *
 * GET  /api/worker/room?since=<message id | ISO time>&limit=100
 *   -> { messages: [{ id, author, to, text, created_at, buttons, reply_to, chosen, source }], cursor }
 *   Oldest first. Pass the returned cursor (last id) as `since` next time.
 *
 * POST /api/worker/room  { author, text, to?, buttons?: [{ label, value }], reply_to? }
 *   author: claude | codex | kaggle | mac | editor (or their names). to: ashish (default) | team | an agent id.
 *   -> { ok, id }
 */
export const dynamic = "force-dynamic";

const NAMES: Record<string, string> = { claude: "claude", codex: "codex", kaggle: "kaggle", "kaggle animator": "kaggle", "kaggle runner": "kaggle", mac: "mac", "mac worker": "mac", editor: "editor", ashish: "ashish", team: "team", everyone: "team", all: "team" };
const who = (v: unknown, fallback: string) => {
  const s = typeof v === "string" ? v.trim().toLowerCase() : "";
  return NAMES[s] ?? (/^[a-z0-9-]{1,40}$/.test(s) ? s : fallback);
};

export async function GET(req: Request) {
  if (!workerAuthorized(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  await ensureDb();
  const q = new URL(req.url).searchParams;
  const since = q.get("since") ?? "";
  const limit = Math.min(200, Math.max(1, Number(q.get("limit")) || 100));
  let after = new Date(0);
  if (since) {
    const byId = await pool.query("select ts from studio_message where id = $1", [since]);
    if (byId.rows[0]) after = byId.rows[0].ts;
    else if (!Number.isNaN(Date.parse(since))) after = new Date(since);
  }
  const r = await pool.query("select * from studio_message where ts > $1 order by ts asc, id asc limit $2", [after, limit]);
  const messages = r.rows.map((m) => ({
    id: m.id,
    author: m.sender,
    to: m.recipient === "team" ? "all" : m.recipient,
    text: m.body,
    created_at: new Date(m.ts).toISOString(),
    buttons: opts(m.options),
    reply_to: m.reply_to,
    chosen: m.chosen,
    source: m.source,
  }));
  return NextResponse.json({ messages, cursor: messages.at(-1)?.id ?? (since || null) });
}

export async function POST(req: Request) {
  if (!workerAuthorized(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  await ensureDb();
  let b: { author?: string; text?: string; to?: string; buttons?: unknown; reply_to?: string };
  try {
    b = await req.json();
  } catch {
    return NextResponse.json({ error: "bad json" }, { status: 400 });
  }
  const author = who(b.author, "");
  const text = typeof b.text === "string" ? b.text.trim().slice(0, 8000) : "";
  if (!author || author === "ashish" || !text) return NextResponse.json({ error: "need author (an agent) and text" }, { status: 400 });
  const id = `c-${randomUUID()}`;
  await pool.query(
    "insert into studio_message (id, sender, recipient, body, source, delivered, options, reply_to) values ($1,$2,$3,$4,'cloud',false,$5,$6)",
    [id, author, who(b.to, "ashish"), text, JSON.stringify(opts(b.buttons)), typeof b.reply_to === "string" ? b.reply_to.slice(0, 80) : null],
  );
  return NextResponse.json({ ok: true, id });
}
