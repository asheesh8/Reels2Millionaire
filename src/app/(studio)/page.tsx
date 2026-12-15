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
import { Empty } from "@/components/ui/empty";
import { ChannelMark, DragHandle, Mono, useDragSensors } from "@/components/studio/bits";
import { useStudio } from "@/lib/studio/store";
import { STAGES, type WidgetKey } from "@/lib/studio/types";

const SPAN: Record<WidgetKey, string> = {
  waiting: "lg:col-span-6",
  kpis: "lg:col-span-6",
  momentum: "lg:col-span-4",
  sources: "lg:col-span-2",
  tonight: "lg:col-span-3",
  upnext: "lg:col-span-3",
};
const TITLE: Record<WidgetKey, string> = {
  waiting: "Waiting on you",
  kpis: "Key numbers",
  momentum: "Views momentum",
  sources: "Where views come from",
  tonight: "Tonight on your Mac",
  upnext: "Up next",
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
          <Mono>{format(new Date(), "EEEE, MMMM d")}</Mono>
          <h1 className="glow-text mt-1.5 font-serif text-[40px] leading-[1.05] sm:text-display">{greet}, Ashish.</h1>
          <p className="mt-1.5 text-md text-text-muted">{review.length ? `${review.length} video${review.length > 1 ? "s" : ""} waiting on you. About ${review.length * 2} minutes.` : state.channels.length ? "Nothing waiting on you. The Mac takes it from here." : "Fresh start. Connect your first channel to get going."}</p>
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
      <p className="mb-3 flex items-center gap-1.5 text-xs text-text-faint"><LayoutGrid className="size-3.5" /> Drag any panel by its handle to rearrange your dashboard. It remembers.</p>

      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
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
  const ch = (cid: string) => state.channels.find((c) => c.id === cid)!;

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
            <span className="min-w-0 flex-1 truncate">{ch(v.channelId).name} · {v.title}</span>
            <span className="text-xs text-accent-text">Ready since {v.readyAt}</span>
            <ArrowRight className="size-4 text-text-faint" />
          </Link>
        ))}
        {unscheduled.map((v) => (
          <Link key={v.id} href="/schedule" className="flex flex-wrap items-center gap-3 border-t border-border py-2.5 text-sm hover:text-accent-text">
            <span className="font-mono text-[11px] tracking-wider text-text-faint">SCHEDULE</span>
            <span className="min-w-0 flex-1 truncate">{ch(v.channelId).name} · {v.title}</span>
            <span className="text-xs text-accent-text">Approved, needs a day</span>
            <ArrowRight className="size-4 text-text-faint" />
          </Link>
        ))}
      </Card>
    );
  }

  if (id === "kpis") {
    return (
      <div className="grid grid-cols-2 gap-3 pr-0 lg:grid-cols-4">
        {["Views · 7 days", "Followers", "Est. payout", "Posting streak"].map((label) => (
          <Card key={label} className="flex flex-col gap-1 px-4 py-3.5">
            <Mono>{label}</Mono>
            <div className="font-mono text-2xl text-text-faint">—</div>
            <div className="text-xs text-text-faint">No data yet</div>
          </Card>
        ))}
      </div>
    );
  }

  if (id === "momentum") {
    return (
      <Card className="h-full px-5 py-4">
        <div className="pr-8 text-sm font-semibold">Views momentum</div>
        <div className="mb-2 text-xs text-text-muted">All channels, all platforms, last 30 days</div>
        <Empty className="h-[220px] py-6" title="No views yet" body="This fills in once your accounts are connected." />
      </Card>
    );
  }

  if (id === "sources") {
    return (
      <Card className="h-full px-5 py-4">
        <div className="mb-4 pr-8 text-sm font-semibold">Where views come from</div>
        <Empty className="py-6" title="Nothing yet" />
      </Card>
    );
  }

  if (id === "tonight") {
    return (
      <Card className="h-full px-5 py-4">
        <div className="mb-3 pr-8 text-sm font-semibold">Tonight on your Mac</div>
        {state.jobs.length === 0 ? <p className="text-sm text-text-muted">Nothing queued for tonight.</p> : null}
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
        <Link href="/pipeline" className="mt-3 inline-flex items-center gap-1 text-xs text-accent-text hover:underline">Change tonight's order <ArrowRight className="size-3" /></Link>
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
