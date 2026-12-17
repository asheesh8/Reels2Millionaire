"use client";
import * as React from "react";
import { Send, Users } from "lucide-react";
import { cn, relative as timeAgo } from "@/lib/utils";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page";
import { Empty } from "@/components/ui/empty";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { Mono } from "@/components/studio/bits";
import { getTeam, sendToAgent } from "@/lib/studio/actions";
import type { Agent, RoomMessage } from "@/lib/studio/types";

const TONE: Record<string, "success" | "accent" | "warning" | "danger" | "neutral"> = { working: "accent", idle: "success", waiting: "warning", error: "danger", offline: "neutral" };
const LABEL: Record<string, string> = { working: "Working", idle: "Ready", waiting: "Waiting", error: "Problem", offline: "Offline" };
/** Agents count as offline when the Mac hasn't reported them for 2 minutes. */
const live = (a: Agent) => (a.lastSeen && Date.now() - Date.parse(a.lastSeen) < 120_000 ? a.status : "offline");
const KNOWN: Record<string, string> = { claude: "Claude", codex: "Codex", kaggle: "Kaggle animator", mac: "Mac worker", editor: "Editor" };
const nameOf = (id: string, agents: Agent[]) => (id === "ashish" ? "You" : id === "team" ? "Everyone" : agents.find((a) => a.id === id)?.name ?? KNOWN[id] ?? id);

export default function Team() {
  const [agents, setAgents] = React.useState<Agent[]>([]);
  const [messages, setMessages] = React.useState<RoomMessage[]>([]);
  const [loaded, setLoaded] = React.useState(false);
  const [who, setWho] = React.useState<string>("team");
  const [text, setText] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const toast = useToast();
  const end = React.useRef<HTMLDivElement>(null);
  const [waitingSince, setWaitingSince] = React.useState<number | null>(null);

  const pull = React.useCallback(() => getTeam().then((t) => { setAgents(t.agents); setMessages(t.messages); }).catch(() => {}).finally(() => setLoaded(true)), []);
  React.useEffect(() => {
    pull();
    const t = setInterval(() => document.visibilityState === "visible" && pull(), 5000);
    return () => clearInterval(t);
  }, [pull]);

  const shown = who === "team" ? messages : messages.filter((m) => m.from === who || m.to === who);
  React.useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [shown.length, who, waitingSince]);

  // After Ashish writes, show "typing" until someone answers (or 60 s pass).
  const lastMine = [...messages].reverse().find((m) => m.from === "ashish");
  const answered = lastMine ? messages.some((m) => m.from !== "ashish" && m.ts > lastMine.ts) : true;
  React.useEffect(() => {
    if (waitingSince && (answered || Date.now() - waitingSince > 60_000)) setWaitingSince(null);
  }, [answered, waitingSince, messages]);
  React.useEffect(() => {
    if (!waitingSince) return;
    const t = setInterval(pull, 2000);
    return () => clearInterval(t);
  }, [waitingSince, pull]);

  async function post(body: string, to: string, choice?: { messageId: string }) {
    setBusy(true);
    try {
      await sendToAgent(to, body, choice);
    } catch {
      setBusy(false);
      toast.error("Couldn't send that. Try again.");
      return false;
    }
    setBusy(false);
    setWaitingSince(Date.now());
    pull();
    return true;
  }
  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim()) return;
    const body = text;
    setText("");
    if (!(await post(body, who))) setText(body);
  }

  const current = agents.find((a) => a.id === who);
  return (
    <>
      <PageHeader title="Team" description="Your AI crew. See what each one is doing, read them talking to each other, and message any of them directly." />
      {loaded && agents.length === 0 ? (
        <Card><Empty icon={Users} title="Your team hasn't checked in yet" body="Once the sync app is running on your Mac, Claude, Codex, the Kaggle animator and the Mac worker show up here." /></Card>
      ) : (
        <div className="grid gap-3 lg:grid-cols-[280px_minmax(0,1fr)]">
          <Card className="flex flex-col gap-1 p-2 lg:self-start">
            <Row active={who === "team"} onClick={() => setWho("team")} title="Team room" sub="Everyone, all messages" />
            {agents.map((a) => {
              const s = live(a);
              return (
                <Row key={a.id} active={who === a.id} onClick={() => setWho(a.id)} title={a.name} sub={a.detail || a.role} right={<Badge tone={TONE[s] ?? "neutral"}>{LABEL[s] ?? s}</Badge>} dot={s} />
              );
            })}
          </Card>

          <Card className="flex min-h-[60dvh] flex-col p-0">
            <div className="flex items-center gap-3 border-b border-border px-5 py-3">
              <div className="min-w-0 flex-1">
                <div className="font-semibold">{current ? current.name : "Team room"}</div>
                <div className="truncate text-xs text-text-muted">{current ? `${current.role}${current.lastSeen ? ` · seen ${timeAgo(current.lastSeen)}` : ""}` : "What the agents are saying to each other"}</div>
              </div>
            </div>
            <div className="flex max-h-[60dvh] flex-1 flex-col gap-3 overflow-y-auto px-5 py-4">
              {shown.length === 0 ? <p className="m-auto text-sm text-text-muted">No messages yet.</p> : null}
              {shown.map((m, i) => {
                const mine = m.from === "ashish";
                // Buttons stay tappable on the newest messages until one is picked.
                const live = !m.chosen && !shown.slice(i + 1).some((x) => x.from === "ashish");
                return (
                  <div key={m.id} className={cn("flex max-w-[85%] flex-col gap-1", mine && "self-end items-end")}>
                    <Mono className="normal-case tracking-normal">
                      {nameOf(m.from, agents)} → {nameOf(m.to, agents)} · {timeAgo(m.ts)}
                      {m.source === "quick" ? " · quick reply (Gemini stand-in)" : ""}
                    </Mono>
                    <div className={cn("whitespace-pre-wrap break-words rounded-xl px-3.5 py-2.5 text-sm leading-relaxed", mine ? "bg-accent text-on-accent" : "border border-border bg-control")}>{m.body}</div>
                    {!mine && m.options.length ? (
                      <div className="flex flex-wrap gap-1.5 pt-0.5">
                        {m.options.map((o) => {
                          const picked = m.chosen === o.value;
                          return (
                            <button
                              key={o.label}
                              type="button"
                              disabled={!live || busy}
                              onClick={() => void post(o.value, m.from, { messageId: m.id })}
                              className={cn(
                                "rounded-full border px-3 py-1 text-xs transition-colors",
                                picked ? "border-accent bg-accent text-on-accent" : live ? "border-accent/50 text-accent-text hover:bg-accent-subtle" : "border-border text-text-faint",
                              )}
                            >
                              {o.label}
                            </button>
                          );
                        })}
                      </div>
                    ) : null}
                  </div>
                );
              })}
              {waitingSince && !answered ? (
                <div className="flex items-center gap-2 text-xs text-text-muted"><span className="flex gap-1">{[0, 1, 2].map((d) => <span key={d} className="size-1.5 animate-bounce rounded-full bg-text-faint" style={{ animationDelay: `${d * 150}ms` }} />)}</span> The team is reading…</div>
              ) : null}
              <div ref={end} />
            </div>
            <form onSubmit={send} className="flex items-end gap-2 border-t border-border p-3">
              <Textarea
                value={text}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); (e.currentTarget.form as HTMLFormElement).requestSubmit(); } }}
                placeholder={current ? `Message ${current.name}…` : "Message the whole team…"}
                rows={2}
                className="min-h-0 flex-1 resize-none"
              />
              <Button type="submit" variant="primary" size="lg" loading={busy} aria-label="Send"><Send /></Button>
            </form>
          </Card>
        </div>
      )}
    </>
  );
}

function Row({ active, onClick, title, sub, right, dot }: { active: boolean; onClick: () => void; title: string; sub: string; right?: React.ReactNode; dot?: string }) {
  return (
    <button onClick={onClick} className={cn("flex items-center gap-3 rounded-md px-3 py-2.5 text-left transition-colors", active ? "bg-control-active" : "hover:bg-surface-hover")}>
      <span className={cn("size-2 shrink-0 rounded-full", dot === "working" ? "bg-accent shadow-[0_0_8px_var(--accent-9)]" : dot === "idle" ? "bg-success" : dot === "waiting" ? "bg-warning" : dot === "error" ? "bg-danger" : dot ? "bg-text-faint" : "bg-transparent")} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">{title}</span>
        <span className="block truncate text-xs text-text-muted">{sub}</span>
      </span>
      {right}
    </button>
  );
}
