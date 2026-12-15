import { NextResponse } from "next/server";
import { ensureDb, pool } from "@/lib/auth/server";
import { workerAuthorized } from "@/lib/studio/worker-auth";

/**
 * POST /api/worker/status  { id, name?, role?, status, detail? }  (or { agents: [...] })
 * status: working | idle | waiting | error | offline. detail = the current job, one line.
 * Same Bearer WORKER_TOKEN. Shows on the Team page; agents unseen for 2 minutes show offline.
 */
export const dynamic = "force-dynamic";

const STATUS = new Set(["working", "idle", "waiting", "offline", "error"]);
const s = (v: unknown, n: number) => (typeof v === "string" ? v.slice(0, n) : "");

export async function POST(req: Request) {
  if (!workerAuthorized(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  await ensureDb();
  let b: { agents?: unknown[] } & Record<string, unknown>;
  try {
    b = await req.json();
  } catch {
    return NextResponse.json({ error: "bad json" }, { status: 400 });
  }
  const list = (Array.isArray(b.agents) ? b.agents : [b]).slice(0, 20) as Record<string, unknown>[];
  let n = 0;
  for (const a of list) {
    const id = s(a.id, 40).toLowerCase();
    if (!/^[a-z0-9-]{1,40}$/.test(id)) continue;
    await pool.query(
      `insert into studio_agent (id, name, role, status, detail, last_seen, sort) values ($1,coalesce(nullif($2,''),$1),$3,$4,$5,now(),(select coalesce(max(sort),0)+1 from studio_agent))
       on conflict (id) do update set name=coalesce(nullif($2,''), studio_agent.name), role=coalesce(nullif($3,''), studio_agent.role), status=$4, detail=$5, last_seen=now()`,
      [id, s(a.name, 60), s(a.role, 120), STATUS.has(s(a.status, 20)) ? a.status : "idle", s(a.detail, 300)],
    );
    n++;
  }
  return NextResponse.json({ ok: true, updated: n });
}
