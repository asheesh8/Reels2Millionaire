"use client";
import * as React from "react";
import Link from "next/link";
import { format } from "date-fns";
import { Check, RotateCcw, Undo2 } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button, buttonClass } from "@/components/ui/button";
import { Empty } from "@/components/ui/empty";
import { PageHeader } from "@/components/ui/page";
import { useToast } from "@/components/ui/toast";
import { ChannelMark, Mono, VideoThumb } from "@/components/studio/bits";
import { useStudio, useChannelOf } from "@/lib/studio/store";
import { PLATFORMS, type Video } from "@/lib/studio/types";

export default function Queue() {
  const { state } = useStudio();
  const review = state.videos.filter((v) => v.status === "review");
  const decided = state.videos.filter((v) => v.status === "redo" || (v.status === "approved" && !v.slot));
  return (
    <>
      <PageHeader title="Review queue" description="Nothing posts until you approve it. Approved videos go to the Schedule, where you drag them onto a day." />
      {review.length ? (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {review.map((v) => <QueueCard key={v.id} video={v} />)}
        </div>
      ) : (
        <Card><Empty title="You're all caught up" body="Finished videos from your Mac land here." /></Card>
      )}
      {decided.length ? (
        <section className="mt-8">
          <Mono className="mb-3">Decided today</Mono>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {decided.map((v) => <QueueCard key={v.id} video={v} />)}
          </div>
        </section>
      ) : null}
    </>
  );
}

function QueueCard({ video: v }: { video: Video }) {
  const { state, dispatch } = useStudio();
  const toast = useToast();
  const ch = useChannelOf()(v.channelId);
  return (
    <Card className="flex gap-4 p-4">
      {v.fileUrl ? (
        <video src={v.fileUrl} controls playsInline preload="metadata" className="aspect-[9/16] w-[104px] shrink-0 rounded-md bg-black object-cover" />
      ) : (
        <VideoThumb video={v} width={104} />
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="flex items-center gap-2">
          <ChannelMark channel={ch} size={20} />
          <Mono className="truncate">{ch.name} · {v.episode}</Mono>
        </div>
        <div className="text-md font-semibold leading-snug">{v.title}</div>
        <p className="text-sm text-text-muted">{v.caption} <span className="text-accent-text">{v.hashtags.join(" ")}</span></p>
        <div className="flex flex-wrap gap-1.5">
          {PLATFORMS.filter((p) => v.platforms.includes(p.key)).map((p) => (
            <span key={p.key} className="inline-flex items-center gap-1 rounded-full bg-accent-subtle px-2 py-0.5 text-xs text-accent-text"><Check className="size-3" />{p.short}</span>
          ))}
        </div>
        <div className="mt-auto pt-1">
          {v.status === "review" ? (
            <div className="flex gap-2">
              <Button variant="primary" size="lg" className="flex-1" onClick={() => { dispatch({ type: "approve", id: v.id }); toast.success("Approved. Drag it onto a day in Schedule."); }}>
                <Check /> Approve
              </Button>
              <Button size="lg" onClick={() => dispatch({ type: "redo", id: v.id })}><RotateCcw /> Redo</Button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <span className={v.status === "redo" ? "flex-1 rounded-md bg-warning-subtle px-3 py-2 text-sm font-medium text-warning" : "flex-1 rounded-md bg-success-subtle px-3 py-2 text-sm font-medium text-success"}>
                {v.status === "redo" ? "Sent back for a redo tonight" : v.slot ? `Posting ${format(new Date(v.slot + "T12:00"), "EEE MMM d")}` : "Needs a day"}
              </span>
              {v.status === "approved" && !v.slot ? <Link href="/schedule" className={buttonClass("secondary", "lg")}>Schedule</Link> : null}
              <Button variant="ghost" size="icon" aria-label="Undo" title="Undo" onClick={() => dispatch({ type: "undo", id: v.id })}><Undo2 /></Button>
            </div>
          )}
        </div>
      </div>
    </Card>
  );
}
