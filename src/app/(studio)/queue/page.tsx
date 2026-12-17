"use client";
import * as React from "react";
import Link from "next/link";
import { format } from "date-fns";
import { CalendarPlus, Check, Copy, Inbox, Music, RotateCcw, Undo2 } from "lucide-react";
import { VideoPlayer } from "@/components/studio/video-player";
import { cn } from "@/lib/utils";
import { Card } from "@/components/ui/card";
import { Button, buttonClass } from "@/components/ui/button";
import { Empty } from "@/components/ui/empty";
import { PageHeader } from "@/components/ui/page";
import { Textarea } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { ChannelMark, Mono } from "@/components/studio/bits";
import { useStudio, useChannelOf } from "@/lib/studio/store";
import { sendToAgent } from "@/lib/studio/actions";
import { PLATFORMS, type Video } from "@/lib/studio/types";

export default function Queue() {
  const { state, loaded } = useStudio();
  const review = state.videos.filter((v) => v.status === "review");
  const needsDay = state.videos.filter((v) => v.status === "approved" && !v.slot);
  const sentBack = state.videos.filter((v) => v.status === "redo");
  return (
    <>
      <PageHeader
        title="Review queue"
        description="Watch each finished video. Approve it to post, or send it back with a note. Nothing posts until you approve."
        actions={review.length ? <span className="rounded-full bg-accent px-3 py-1 text-sm font-semibold text-on-accent shadow-[0_0_16px_var(--accent-9)]">{review.length} to watch</span> : null}
      />
      {!loaded ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{[0, 1].map((i) => <Card key={i} className="h-[420px] animate-pulse" />)}</div>
      ) : review.length ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {review.map((v) => <ReviewCard key={v.id} video={v} />)}
        </div>
      ) : (
        <Card><Empty icon={Inbox} title="You're all caught up" body="When the team finishes a video, it shows up here to watch and approve." /></Card>
      )}

      {needsDay.length ? (
        <section className="mt-8">
          <div className="mb-3 flex items-center justify-between gap-2">
            <Mono>Approved · needs a day</Mono>
            <Link href="/schedule" className={buttonClass("secondary", "sm")}><CalendarPlus /> Open schedule</Link>
          </div>
          <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">{needsDay.map((v) => <DoneRow key={v.id} video={v} />)}</div>
        </section>
      ) : null}
      {sentBack.length ? (
        <section className="mt-8">
          <Mono className="mb-3">Sent back for a redo</Mono>
          <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">{sentBack.map((v) => <DoneRow key={v.id} video={v} />)}</div>
        </section>
      ) : null}
    </>
  );
}

function ReviewCard({ video: v }: { video: Video }) {
  const { dispatch } = useStudio();
  const toast = useToast();
  const ch = useChannelOf()(v.channelId);
  const [redo, setRedo] = React.useState(false);
  const [note, setNote] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const caption = [v.caption, v.hashtags.join(" ")].filter(Boolean).join(" ");

  const sendBack = async () => {
    setBusy(true);
    try {
      await sendToAgent("team", `Redo "${v.title}" (${v.id}): ${note.trim() || "Ashish sent it back without a note."}`);
    } catch {
      setBusy(false);
      return toast.error("Couldn't send the note. Try again.");
    }
    dispatch({ type: "redo", id: v.id });
    toast.success("Sent back. The team got your note in the Team room.");
    setBusy(false);
  };

  return (
    <Card className="rise-in flex flex-col gap-3 p-3 transition-shadow hover:shadow-[0_0_28px_color-mix(in_oklab,var(--accent-9)_18%,transparent)]">
      <VideoPlayer src={v.fileUrl} poster={v.poster} className="w-full" />
      <div className="flex flex-col gap-2 px-1">
        <div className="flex items-center gap-2">
          <ChannelMark channel={ch} size={20} />
          <Mono className="min-w-0 flex-1 truncate">{ch.name}{v.length ? ` · ${v.length}` : ""}</Mono>
          {v.readyAt ? <span className="shrink-0 text-[11px] text-text-faint">Ready {v.readyAt}</span> : null}
        </div>
        <div className="text-md font-semibold leading-snug">{v.title}</div>
        {caption ? (
          <div className="flex items-start gap-2 rounded-md bg-control px-2.5 py-2">
            <p className="min-w-0 flex-1 text-sm text-text-muted">{v.caption} <span className="text-accent-text">{v.hashtags.join(" ")}</span></p>
            <button type="button" aria-label="Copy caption" title="Copy caption" onClick={() => navigator.clipboard.writeText(caption).then(() => toast.success("Caption copied"), () => toast.error("Couldn't copy"))} className="shrink-0 rounded p-1 text-text-faint hover:bg-surface-hover hover:text-text"><Copy className="size-3.5" /></button>
          </div>
        ) : <p className="text-xs text-text-faint">No caption yet.</p>}
        {v.platforms.length ? (
          <div className="flex flex-wrap gap-1.5">
            {PLATFORMS.filter((p) => v.platforms.includes(p.key)).map((p) => (
              <span key={p.key} className="inline-flex items-center gap-1 rounded-full bg-accent-subtle px-2 py-0.5 text-xs text-accent-text"><Check className="size-3" />{p.short}</span>
            ))}
          </div>
        ) : null}
        {v.clipId ? (
          <Link href={`/editor?clip=${encodeURIComponent(v.clipId)}`} className="inline-flex w-fit items-center gap-1 text-xs text-accent-text hover:underline"><Music className="size-3" /> Song and lyrics in the Editor</Link>
        ) : null}
      </div>

      {redo ? (
        <div className="flex flex-col gap-2 rounded-md border border-border p-2.5">
          <label htmlFor={`redo-${v.id}`} className="text-xs font-medium text-text-muted">What should change?</label>
          <Textarea id={`redo-${v.id}`} value={note} onChange={(e) => setNote(e.target.value)} rows={2} placeholder="e.g. the ending feels slow, swap shot 4" autoFocus />
          <div className="flex gap-2">
            <Button variant="primary" className="flex-1" loading={busy} onClick={() => void sendBack()}><RotateCcw /> Send back</Button>
            <Button variant="ghost" onClick={() => setRedo(false)}>Cancel</Button>
          </div>
        </div>
      ) : (
        <div className="flex gap-2">
          <Button variant="primary" size="lg" className="neon flex-1" onClick={() => { dispatch({ type: "approve", id: v.id }); toast.success("Approved. Now give it a day in Schedule."); }}>
            <Check /> Approve
          </Button>
          <Button size="lg" onClick={() => setRedo(true)}><RotateCcw /> Redo</Button>
        </div>
      )}
    </Card>
  );
}

/** A video Ashish already decided on: one line, with undo. */
function DoneRow({ video: v }: { video: Video }) {
  const { dispatch } = useStudio();
  const ch = useChannelOf()(v.channelId);
  return (
    <Card className="flex items-center gap-3 p-2.5">
      <div className="h-14 w-8 shrink-0 overflow-hidden rounded-sm bg-black/80">
        {v.poster ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={v.poster} alt="" className="size-full object-cover" />
        ) : null}
      </div>
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-medium">{v.title}</div>
        <div className={cn("text-xs", v.status === "redo" ? "text-warning" : "text-success")}>
          {v.status === "redo" ? "Sent back for a redo" : v.slot ? `Posting ${format(new Date(v.slot + "T12:00"), "EEE MMM d")}` : `Approved · ${ch.name}`}
        </div>
      </div>
      <Button variant="ghost" size="sm" title="Put it back in review" onClick={() => dispatch({ type: "undo", id: v.id })}><Undo2 /> Undo</Button>
    </Card>
  );
}
