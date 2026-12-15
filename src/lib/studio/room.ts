import "server-only";
import { randomUUID } from "node:crypto";
import { pool } from "@/lib/auth/server";

/**
 * The Team room's quick answers. When Ashish writes in the room, the agents who
 * have something useful to say answer right away, each in its own voice, with a
 * few tap-to-send follow-ups. Agents with nothing to add stay quiet.
 *
 * These are stand-ins: they answer and plan, but never claim to have done work.
 * Real work still goes to the team (the Mac sync copies every message into
 * room/log.md, where Claude and Codex pick it up).
 *
 * Model: free Gemini (GEMINI_API_KEY). ROOM_MODEL=mock gives canned replies for tests.
 */

const PERSONAS: Record<string, { name: string; job: string }> = {
  claude: { name: "Claude", job: "Director and team lead. Plans videos, writes the story and shot list, checks quality, decides what happens next, hands out jobs." },
  codex: { name: "Codex", job: "Artist. Draws key frames, characters, eye/smile variants and overlay stickers in the painterly look Ashish picked. Also reviews clips frame by frame." },
  kaggle: { name: "Kaggle animator", job: "Runs Wan 2.2 on free Kaggle GPUs (about 30 GPU hours a week) to animate hair, cloth and effects on masked parts of drawings." },
  mac: { name: "Mac worker", job: "Ashish's Mac. Renders shots overnight, edits the final cut with Remotion/ffmpeg, renders exports with music, uploads clips to the dashboard." },
};

const RULES = `You are the AI crew of "Faceless Studio", Ashish's own side hustle: short animated videos (60 s+) for TikTok and YouTube Shorts, set to real songs, drawn limited animation (painterly look, faces never redrawn by AI, no looping clips, smooth motion only, no camera pans).

Ashish just wrote in the team group chat. Decide which crew members should answer. Only members with something genuinely useful to add reply; the others stay silent. Usually 1 reply, at most 3. If he wrote to one member directly, only that member replies.

How to write:
- Talk like a friendly teammate texting: short, plain words, no jargon, no markdown headers. 1 to 4 short sentences each.
- Never claim you already did, started or finished real work (drawing, rendering, uploading). You can't act from this chat. Say what you'd do and that it's going to the team; the team reads this chat.
- Never invent files, numbers, deadlines or results. Use only the studio facts given. If you don't know, say so.
- Each reply gets 2 to 4 tap-to-send follow-ups ("options"): short things Ashish might say next, written as his words (e.g. "What's next?", "Use option B", "Show me the shot list"). Max 40 characters each.
- If his message is unclear (like "?"), one member asks what he means and offers likely options.`;

type Reply = { agent: string; text: string; options: string[] };

async function context() {
  const [msgs, jobs, clips, agents] = await Promise.all([
    pool.query("select * from (select ts, sender, recipient, body from studio_message order by ts desc limit 30) t order by ts asc"),
    pool.query("select title, stages, note from studio_job order by sort, updated_at limit 10"),
    pool.query("select job_id, label, source, rendered_at from studio_clip order by rendered_at desc limit 12"),
    pool.query("select id, status, detail, last_seen from studio_agent"),
  ]);
  const name = (id: string) => (id === "ashish" ? "Ashish" : id === "team" ? "everyone" : PERSONAS[id]?.name ?? id);
  const chat = msgs.rows.map((m) => `[${new Date(m.ts).toISOString().slice(0, 16)}] ${name(m.sender)} → ${name(m.recipient)}: ${String(m.body).slice(0, 1200)}`).join("\n");
  const facts = [
    `Now: ${new Date().toLocaleString("en-US", { timeZone: "America/New_York" })} ET`,
    "Jobs: " + (jobs.rows.map((j) => `${j.title} (${j.note || "no note"})`).join("; ") || "none"),
    "Latest clips: " + (clips.rows.map((c) => `${c.job_id} ${c.label} [${c.source}]`).join("; ") || "none"),
    "Agent status: " + agents.rows.map((a) => `${name(a.id)}: ${a.status}${a.detail ? ` (${a.detail})` : ""}`).join("; "),
  ].join("\n");
  return { chat, facts };
}

const SCHEMA = {
  type: "object",
  properties: {
    replies: {
      type: "array",
      items: {
        type: "object",
        properties: {
          agent: { type: "string", description: `One of: ${Object.keys(PERSONAS).join(", ")}` },
          text: { type: "string" },
          options: { type: "array", items: { type: "string" } },
        },
        required: ["agent", "text", "options"],
      },
    },
  },
  required: ["replies"],
};

async function askGemini(prompt: string): Promise<Reply[]> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error("no model");
  const model = process.env.ROOM_GEMINI_MODEL || "gemini-flash-latest";
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: RULES }] },
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: { responseMimeType: "application/json", responseSchema: SCHEMA, temperature: 0.7, maxOutputTokens: 1500 },
    }),
    signal: AbortSignal.timeout(40_000),
  });
  if (!res.ok) throw new Error(`Gemini ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const j = await res.json();
  const text = j?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? "").join("") ?? "";
  return (JSON.parse(text).replies ?? []) as Reply[];
}

function mock(to: string, body: string): Reply[] {
  const who = PERSONAS[to] ? to : "claude";
  return [{ agent: who, text: `(test reply) Got "${body.slice(0, 60)}". Here's what I'd do next.`, options: ["What's next?", "Show me the plan"] }];
}

/** Answers one of Ashish's room messages. Safe to call in the background. */
export async function answerInRoom(messageId: string) {
  const m = (await pool.query("select sender, recipient, body from studio_message where id = $1", [messageId])).rows[0];
  if (!m || m.sender !== "ashish") return;
  // Straight to Codex while the Mac is on: the real Codex answers, no stand-in needed.
  if (m.recipient === "codex") {
    const mac = (await pool.query("select last_seen from studio_agent where id = 'mac'")).rows[0];
    if (mac?.last_seen && Date.now() - new Date(mac.last_seen).getTime() < 120_000) return;
  }
  let replies: Reply[];
  try {
    if (process.env.ROOM_MODEL === "mock") replies = mock(m.recipient, m.body);
    else {
      const { chat, facts } = await context();
      const target = m.recipient === "team" ? "the whole crew" : PERSONAS[m.recipient]?.name ?? m.recipient;
      const crew = Object.entries(PERSONAS).map(([id, p]) => `- ${id} (${p.name}): ${p.job}`).join("\n");
      replies = await askGemini(`Crew:\n${crew}\n\nStudio facts:\n${facts}\n\nRecent chat:\n${chat}\n\nAshish's new message (to ${target}): ${m.body}`);
    }
  } catch (e) {
    const msg = (e as Error).message;
    console.error("room answer failed", msg);
    if (msg === "no model") return; // nothing set up to answer instantly; the team still gets it via the Mac
    replies = [{ agent: "claude", text: "I couldn't answer that just now (the free AI hit a limit or hiccup). The team still got your message.", options: ["Try again"] }];
  }
  const only = m.recipient !== "team" && PERSONAS[m.recipient] ? m.recipient : null;
  const clean = replies
    .filter((r) => PERSONAS[r.agent] && r.text?.trim() && (!only || r.agent === only))
    .slice(0, 3);
  let t = Date.now();
  for (const r of clean) {
    await pool.query(
      "insert into studio_message (id, ts, sender, recipient, body, source, delivered, options, reply_to) values ($1, $2, $3, 'ashish', $4, 'quick', false, $5, $6)",
      [`c-${randomUUID()}`, new Date(++t), r.agent, r.text.trim().slice(0, 2000), JSON.stringify((r.options ?? []).map((o) => String(o).slice(0, 60)).filter(Boolean).slice(0, 4).map((o) => ({ label: o, value: o }))), messageId],
    );
  }
}
