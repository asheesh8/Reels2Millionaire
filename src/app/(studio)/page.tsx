"use client";
import * as React from "react";
import Link from "next/link";
import { format } from "date-fns";
import { ArrowRight, LayoutGrid, RotateCcw } from "lucide-react";
import { DndContext, closestCenter, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, rectSortingStrategy, useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { cn } from "@/lib/utils";
import { Card } from "@/components/ui/card";
import { buttonClass } from "@/components/ui/button";
import { ChannelMark, DragHandle, Mono, useDragSensors } from "@/components/studio/bits";
import { useStudio, useChannelOf } from "@/lib/studio/store";
import { STAGES, type WidgetKey } from "@/lib/studio/types";

const SPAN: Record<WidgetKey, string> = {
  waiting: "lg:col-span-6",
  latest: "lg:col-span-6",
  tonight: "lg:col-span-3",
  upnext: "lg:col-span-3",
};
const TITLE: Record<WidgetKey, string> = {
  waiting: "Waiting on you",
  latest: "Finished videos",
  tonight: "Being made now",
  upnext: "Up next",
};

const STATUS: Partial<Record<string, [string, string]>> = {
  review: ["To review", "bg-accent text-on-accent"],
  approved: ["Approved", "bg-success text-white"],
  redo: ["Redo", "bg-warning text-black"],
  posted: ["Posted", "bg-black/70 text-white"],
};

export default function Overview() {
  const { state, dispatch } = useStudio();
  const sensors = useDragSensors();
  const [hour, setHour] = React.useState<number | null>(null);
  React.useEffect(() => setHour(new Date().getHours()), []);
  const greet = hour === null ? "Hello" : hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const review = state.videos.filter((v) => v.status === "review");

  const onDragEnd = (e: DragEndEvent) => {
    if (e.over && e.active.id !== e.over.id) dispatch({ type: "moveWidget", from: e.active.id as WidgetKey, to: e.over.id as WidgetKey });
  };

  return (
    <>
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <Mono>{hour === null ? "\u00a0" : format(new Date(), "EEEE, MMMM d")}</Mono>
          <h1 className="glow-text mt-1.5 font-serif text-[40px] leading-[1.05] sm:text-display">{greet}, Ashish.</h1>
          <p className="mt-1.5 text-md text-text-muted">{review.length ? `${review.length} video${review.length > 1 ? "s" : ""} waiting on you. About ${review.length * 2} minutes.` : state.channels.length ? "Nothing waiting on you. The Mac takes it from here." : "Nothing waiting on you right now."}</p>
        </div>
        <div className="flex gap-2">
          <button onClick={() => dispatch({ type: "resetLayout" })} className={buttonClass("ghost", "lg")} title="Put the widgets back in their first order">
            <RotateCcw /> Reset layout
          </button>
          {review.length ? (
            <Link href="/queue" className={buttonClass("primary", "lg", "neon")}>
              Review {review.length} <ArrowRight />
            </Link>
          ) : null}
        </div>
      </div>
      <p className="mb-3 flex items-center gap-1.5 text-xs text-text-faint"><LayoutGrid className="size-3.5" /> Drag a panel by its handle to move it.</p>

      <DndContext id="overview" sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={state.widgets} strategy={rectSortingStrategy}>
          <div className="grid grid-cols-1 gap-3 lg:grid-flow-row-dense lg:grid-cols-6">
            {state.widgets.map((w) => (
              <Widget key={w} id={w} />
            ))}
          </div>
        </SortableContext>
      </DndContext>
    </>
  );
}

function Widget({ id }: { id: WidgetKey }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id });
  return (
    <section
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn("relative min-w-0", SPAN[id], isDragging && "z-20 opacity-90 [&>*]:shadow-lg [&>*]:ring-2 [&>*]:ring-accent")}
      aria-label={TITLE[id]}
    >
      <DragHandle ref={setActivatorNodeRef} label={`Move ${TITLE[id]}`} className="absolute right-2 top-2 z-10" {...attributes} {...listeners} />
      <WidgetBody id={id} />
    </section>
  );
}

function WidgetBody({ id }: { id: WidgetKey }) {
  const { state } = useStudio();
  const ch = useChannelOf();

  if (id === "waiting") {
    const review = state.videos.filter((v) => v.status === "review");
    const unscheduled = state.videos.filter((v) => v.status === "approved" && !v.slot);
    return (
      <Card className={cn("px-5 py-4", review.length && "border-accent-border")}>
        <div className="mb-2 flex items-center gap-2 text-sm font-semibold"><span className="size-1.5 rounded-full bg-accent shadow-[0_0_10px_var(--accent-9)]" /> Waiting on you</div>
        {review.length + unscheduled.length === 0 ? <p className="py-2 text-sm text-text-muted">All clear.</p> : null}
        {review.map((v) => (
          <Link key={v.id} href="/queue" className="flex flex-wrap items-center gap-3 border-t border-border py-2.5 text-sm hover:text-accent-text">
            <span className="font-mono text-[11px] tracking-wider text-text-faint">REVIEW</span>
            <span className="min-w-0 flex-1 truncate">{state.channels.some((c) => c.id === v.channelId) ? `${ch(v.channelId).name} · ` : ""}{v.title}</span>
            <span className="text-xs text-accent-text">Ready since {v.readyAt}</span>
            <ArrowRight className="size-4 text-text-faint" />
          </Link>
        ))}
        {unscheduled.map((v) => (
          <Link key={v.id} href="/schedule" className="flex flex-wrap items-center gap-3 border-t border-border py-2.5 text-sm hover:text-accent-text">
            <span className="font-mono text-[11px] tracking-wider text-text-faint">SCHEDULE</span>
            <span className="min-w-0 flex-1 truncate">{state.channels.some((c) => c.id === v.channelId) ? `${ch(v.channelId).name} · ` : ""}{v.title}</span>
            <span className="text-xs text-accent-text">Approved, needs a day</span>
            <ArrowRight className="size-4 text-text-faint" />
          </Link>
        ))}
      </Card>
    );
  }

  if (id === "latest") {
    const done = state.videos.slice(0, 8);
    return (
      <Card className="px-5 py-4">
        <div className="mb-3 pr-8 text-sm font-semibold">Finished videos</div>
        {done.length ? (
          <div className="flex gap-3 overflow-x-auto pb-1">
            {done.map((v) => (
              <Link key={v.id} href={v.status === "review" ? "/queue" : v.clipId ? `/editor?clip=${encodeURIComponent(v.clipId)}` : "/queue"} className="group flex w-24 shrink-0 flex-col gap-1.5">
                <div className="relative aspect-[9/16] overflow-hidden rounded-md bg-black/80 transition-shadow duration-300 group-hover:shadow-[0_0_20px_color-mix(in_oklab,var(--accent-9)_45%,transparent)]">
                  {v.poster ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={v.poster} alt="" loading="lazy" className="size-full object-cover transition-transform duration-300 group-hover:scale-105" />
                  ) : null}
                  <span className={cn("absolute left-1 top-1 rounded-sm px-1 text-[10px] font-medium", STATUS[v.status]?.[1])}>{STATUS[v.status]?.[0] ?? v.status}</span>
                </div>
                <span className="line-clamp-2 text-xs leading-snug text-text-muted group-hover:text-text">{v.title}</span>
              </Link>
            ))}
          </div>
        ) : (
          <p className="text-sm text-text-muted">No finished videos yet. They show up here when the team marks one final.</p>
        )}
      </Card>
    );
  }

  if (id === "tonight") {
    return (
      <Card className="h-full px-5 py-4">
        <div className="mb-3 pr-8 text-sm font-semibold">Being made now</div>
        {state.jobs.length === 0 ? <p className="text-sm text-text-muted">Nothing being made right now.</p> : null}
        <ul className="grid gap-2.5">
          {state.jobs.map((j) => {
            const done = j.stages.filter((s) => s === "done").length;
            const flag = j.stages.includes("flag");
            const at = j.stages.findIndex((s) => s !== "done");
            return (
              <li key={j.id} className="flex items-center gap-3 text-sm">
                <ChannelMark channel={ch(j.channelId)} size={22} />
                <span className="min-w-0 flex-1 truncate">{j.title}</span>
                <span className={cn("text-xs", flag ? "text-warning" : "text-text-muted")}>{flag ? "Red flag" : at < 0 ? "Ready" : STAGES[at]}</span>
                <span className="h-1.5 w-16 overflow-hidden rounded-full bg-control"><span className="block h-full rounded-full bg-accent" style={{ width: `${(done / STAGES.length) * 100}%` }} /></span>
              </li>
            );
          })}
        </ul>
        <Link href="/pipeline" className="mt-3 inline-flex items-center gap-1 text-xs text-accent-text hover:underline">Change the order <ArrowRight className="size-3" /></Link>
      </Card>
    );
  }

  // upnext
  const next = state.videos.filter((v) => v.slot).sort((a, b) => a.slot!.localeCompare(b.slot!)).slice(0, 4);
  return (
    <Card className="h-full px-5 py-4">
      <div className="mb-3 pr-8 text-sm font-semibold">Up next</div>
      {next.length ? (
        <ul className="grid gap-2.5">
          {next.map((v) => (
            <li key={v.id} className="flex items-center gap-3 text-sm">
              <ChannelMark channel={ch(v.channelId)} size={22} />
              <span className="min-w-0 flex-1 truncate">{v.title}</span>
              <span className="tnum text-xs text-text-muted">{format(new Date(v.slot + "T12:00"), "EEE")} · {ch(v.channelId).time}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-text-muted">Nothing scheduled yet.</p>
      )}
      <Link href="/schedule" className="mt-3 inline-flex items-center gap-1 text-xs text-accent-text hover:underline">Open schedule <ArrowRight className="size-3" /></Link>
    </Card>
  );
}
