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
import { Mono } from "@/components/studio/bits";
import { getTeam, sendToAgent } from "@/lib/studio/actions";
import type { Agent, RoomMessage } from "@/lib/studio/types";

const TONE: Record<string, "success" | "accent" | "warning" | "danger" | "neutral"> = { working: "accent", idle: "success", waiting: "warning", error: "danger", offline: "neutral" };
const LABEL: Record<string, string> = { working: "Working", idle: "Ready", waiting: "Waiting", error: "Problem", offline: "Offline" };
/** Agents count as offline when the Mac hasn't reported them for 2 minutes. */
const live = (a: Agent) => (a.lastSeen && Date.now() - Date.parse(a.lastSeen) < 120_000 ? a.status : "offline");
const nameOf = (id: string, agents: Agent[]) => (id === "ashish" ? "You" : id === "team" ? "Everyone" : agents.find((a) => a.id === id)?.name ?? id);

export default function Team() {
  const [agents, setAgents] = React.useState<Agent[]>([]);
  const [messages, setMessages] = React.useState<RoomMessage[]>([]);
  const [loaded, setLoaded] = React.useState(false);
  const [who, setWho] = React.useState<string>("team");
  const [text, setText] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const end = React.useRef<HTMLDivElement>(null);

  const pull = React.useCallback(() => getTeam().then((t) => { setAgents(t.agents); setMessages(t.messages); }).catch(() => {}).finally(() => setLoaded(true)), []);
  React.useEffect(() => {
    pull();
    const t = setInterval(() => document.visibilityState === "visible" && pull(), 5000);
    return () => clearInterval(t);
  }, [pull]);

  const shown = who === "team" ? messages : messages.filter((m) => m.from === who || m.to === who);
  React.useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [shown.length, who]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim()) return;
    setBusy(true);
    await sendToAgent(who, text).catch(() => {});
    setText("");
    setBusy(false);
    pull();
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
              {shown.map((m) => {
                const mine = m.from === "ashish";
                return (
                  <div key={m.id} className={cn("flex max-w-[85%] flex-col gap-1", mine && "self-end items-end")}>
                    <Mono className="normal-case tracking-normal">
                      {nameOf(m.from, agents)} → {nameOf(m.to, agents)} · {timeAgo(m.ts)}
                      {mine && !m.delivered ? " · waiting for your Mac" : ""}
                    </Mono>
                    <div className={cn("whitespace-pre-wrap break-words rounded-xl px-3.5 py-2.5 text-sm leading-relaxed", mine ? "bg-accent text-on-accent" : "border border-border bg-control")}>{m.body}</div>
                  </div>
                );
              })}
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
