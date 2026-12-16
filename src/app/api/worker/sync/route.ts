import { NextResponse } from "next/server";
import { ensureDb, pool } from "@/lib/auth/server";
import { workerAuthorized as authorized } from "@/lib/studio/worker-auth";

/**
 * The Mac's door into the studio. The sync script on the Mac calls this every
 * few seconds with a secret token (WORKER_TOKEN). It reports agents, new team-room
 * messages, jobs and finished videos, and gets back Ashish's messages to deliver
 * plus his review decisions.
 */
export const dynamic = "force-dynamic";

type In = {
  agents?: { id: string; name: string; role?: string; status?: string; detail?: string }[];
  messages?: { id: string; ts?: string; from: string; to?: string; body: string }[];
  jobs?: { id: string; title: string; channelId?: string; stages: string[]; note?: string }[];
  /** true when `jobs` is the full list (jobs missing from it are removed). */
  jobsComplete?: boolean;
  videos?: { id: string; title: string; channelId?: string; episode?: string; length?: string; caption?: string; hashtags?: string[]; platforms?: string[]; readyAt?: string; fileUrl?: string }[];
  delivered?: string[];
  /** Progress on export renders: running, done (result = clip id of the new file) or error. */
  exports?: { id: string; status: string; result?: string; error?: string }[];
};

const STAGE = new Set(["done", "running", "waiting", "flag"]);
const AGENT_STATUS = new Set(["working", "idle", "waiting", "offline", "error"]);
const str = (v: unknown, max = 500) => (typeof v === "string" ? v.slice(0, max) : "");

export async function POST(req: Request) {
  if (!authorized(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  await ensureDb();
  let body: In;
  try {
    body = (await req.json()) as In;
  } catch {
    return NextResponse.json({ error: "bad json" }, { status: 400 });
  }

  const client = await pool.connect();
  try {
    await client.query("begin");
    for (const [i, a] of (body.agents ?? []).slice(0, 20).entries()) {
      const id = str(a.id, 40);
      if (!id) continue;
      await client.query(
        `insert into studio_agent (id, name, role, status, detail, last_seen, sort) values ($1,$2,$3,$4,$5,now(),$6)
         on conflict (id) do update set name=$2, role=$3, status=$4, detail=$5, last_seen=now(), sort=$6`,
        [id, str(a.name, 60) || id, str(a.role, 120), AGENT_STATUS.has(a.status ?? "") ? a.status : "idle", str(a.detail, 300), i],
      );
    }
    for (const m of (body.messages ?? []).slice(0, 200)) {
      const id = str(m.id, 80);
      if (!id || !m.body) continue;
      const ts = m.ts && !Number.isNaN(Date.parse(m.ts)) ? m.ts : new Date().toISOString();
      await client.query(
        // log.md only has minute precision, so a fresh message is stamped with the time it arrives here.
        // That keeps replies after the dashboard messages they answer. Older ones (backfill) keep their own time.
        `insert into studio_message (id, ts, sender, recipient, body, source, delivered)
         values ($1, case when $2::timestamptz > now() - interval '15 minutes' then clock_timestamp() else $2::timestamptz end, $3, $4, $5, 'room', true)
         on conflict (id) do nothing`,
        [id, ts, str(m.from, 40).toLowerCase() || "team", str(m.to, 40).toLowerCase() || "team", str(m.body, 8000)],
      );
    }
    if (body.jobs) {
      const ids: string[] = [];
      for (const j of body.jobs.slice(0, 100)) {
        const id = str(j.id, 80);
        if (!id) continue;
        ids.push(id);
        const stages = (j.stages ?? []).slice(0, 6).map((s) => (STAGE.has(s) ? s : "waiting"));
        while (stages.length < 6) stages.push("waiting");
        await client.query(
          `insert into studio_job (id, title, channel_id, stages, note, sort) values ($1,$2,$3,$4,$5,(select coalesce(max(sort),0)+1 from studio_job))
           on conflict (id) do update set title=$2, channel_id=$3, stages=$4, note=$5, updated_at=now()`,
          [id, str(j.title, 160) || id, str(j.channelId, 40) || "studio", JSON.stringify(stages), str(j.note, 300) || null],
        );
      }
      if (body.jobsComplete) await client.query("delete from studio_job where not (id = any($1))", [ids]);
    }
    if (body.jobsComplete && body.videos) {
      // A cut the team pulled back (no longer marked FINAL) leaves the queue, unless Ashish already acted on it.
      const keep = body.videos.map((v) => str(v.id, 80)).filter(Boolean);
      await client.query("delete from studio_video where status = 'review' and slot is null and not (id = any($1))", [keep]);
    }
    for (const v of (body.videos ?? []).slice(0, 50)) {
      const id = str(v.id, 80);
      if (!id) continue;
      // Status and posting day belong to Ashish: set only when the video first arrives.
      await client.query(
        `insert into studio_video (id, channel_id, title, episode, length, caption, hashtags, platforms, ready_at, file_url)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
         on conflict (id) do update set channel_id=$2, title=$3, episode=$4, length=$5, caption=$6, hashtags=$7, platforms=$8, ready_at=$9, file_url=coalesce($10, studio_video.file_url), updated_at=now()`,
        [
          id,
          str(v.channelId, 40) || "studio",
          str(v.title, 160) || id,
          str(v.episode, 40),
          str(v.length, 10),
          str(v.caption, 2200),
          JSON.stringify((v.hashtags ?? []).slice(0, 5).map((h) => str(h, 60))),
          JSON.stringify((v.platforms ?? ["tiktok", "youtube"]).slice(0, 4)),
          str(v.readyAt, 40),
          v.fileUrl && /^https:\/\//.test(v.fileUrl) ? v.fileUrl.slice(0, 500) : null,
        ],
      );
    }
    for (const x of (body.exports ?? []).slice(0, 20)) {
      if (!["running", "done", "error"].includes(x.status)) continue;
      await client.query("update studio_export set status=$2, result=coalesce($3, result), error=$4, updated_at=now() where id=$1", [str(x.id, 80), x.status, str(x.result, 300) || null, str(x.error, 500) || null]);
    }
    const delivered = (body.delivered ?? []).filter((x) => typeof x === "string").slice(0, 200);
    if (delivered.length) await client.query("update studio_message set delivered = true where id = any($1)", [delivered]);
    await client.query("commit");
  } catch (e) {
    await client.query("rollback");
    console.error("worker sync failed", e);
    return NextResponse.json({ error: "sync failed" }, { status: 500 });
  } finally {
    client.release();
  }

  const [outbox, decisions, order, exports] = await Promise.all([
    pool.query("select id, sender as from, recipient as to, body, ts from studio_message where source in ('dashboard','cloud','quick') and not delivered order by ts limit 20"),
    pool.query("select id, status, slot from studio_video"),
    pool.query("select id from studio_job order by sort, updated_at"),
    pool.query(
      `select e.id, e.clip_id as "clipId", e.with_music as "withMusic", e.settings, e.lyrics, t.pathname as "trackPath", t.name as "trackName"
       from studio_export e left join studio_track t on t.id = e.track_id where e.status = 'queued' order by e.created_at limit 5`,
    ),
  ]);
  return NextResponse.json({ outbox: outbox.rows, videos: decisions.rows, jobOrder: order.rows.map((r) => r.id), exports: exports.rows });
}
