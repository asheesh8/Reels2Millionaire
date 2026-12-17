"use client";
import * as React from "react";
import { addDays, format } from "date-fns";
import { CalendarPlus, Lock } from "lucide-react";
import { DndContext, DragOverlay, pointerWithin, useDraggable, useDroppable, type DragEndEvent, type DragStartEvent } from "@dnd-kit/core";
import { cn } from "@/lib/utils";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page";
import { useToast } from "@/components/ui/toast";
import { ChannelMark, Mono, useDragSensors } from "@/components/studio/bits";
import { useStudio } from "@/lib/studio/store";
import { STUDIO_CHANNEL, type Channel, type Video } from "@/lib/studio/types";

const TRAY = "tray";

export default function Schedule() {
  const { state, dispatch } = useStudio();
  // Videos without a channel yet get a plain "Studio" row so they can still be scheduled.
  const rows = state.videos.some((v) => !state.channels.some((c) => c.id === v.channelId)) ? [...state.channels, STUDIO_CHANNEL] : state.channels;
  const toast = useToast();
  const sensors = useDragSensors();
  const [dragging, setDragging] = React.useState<Video | null>(null);
  const [days, setDays] = React.useState<Date[]>([]);
  React.useEffect(() => setDays(Array.from({ length: 7 }, (_, i) => addDays(new Date(), i))), []);

  const tray = state.videos.filter((v) => v.status === "approved" && !v.slot);
  const locked = state.videos.filter((v) => v.status === "review");
  const at = (cid: string, day: string) => state.videos.find((v) => v.channelId === cid && v.slot === day && v.status !== "redo");

  const onStart = (e: DragStartEvent) => setDragging(state.videos.find((v) => v.id === e.active.id) ?? null);
  const onEnd = (e: DragEndEvent) => {
    setDragging(null);
    const v = state.videos.find((x) => x.id === e.active.id);
    if (!v || !e.over) return;
    if (e.over.id === TRAY) {
      if (v.slot) dispatch({ type: "place", id: v.id, slot: null });
      return;
    }
    const [cid, day] = String(e.over.id).split("|");
    if (cid !== v.channelId) {
      toast.error(`That row is ${state.channels.find((c) => c.id === cid)?.name}. Drop it in its own channel's row.`);
      return;
    }
    if (v.slot === day) return;
    const swapped = at(cid, day);
    dispatch({ type: "place", id: v.id, slot: day });
    toast.success(swapped ? `Swapped with "${swapped.title}".` : `Posting ${format(new Date(day + "T12:00"), "EEE MMM d")} at ${state.channels.find((c) => c.id === cid)?.time}.`);
  };

  return (
    <>
      <PageHeader title="Schedule" description="Drag approved videos onto a day. Drop on a full day to swap, or drag back to the tray to unschedule. One video a day per channel; an empty day means nothing good enough was ready." />
      <DndContext id="schedule" sensors={sensors} collisionDetection={pointerWithin} onDragStart={onStart} onDragEnd={onEnd} onDragCancel={() => setDragging(null)}>
        <div className="flex flex-col gap-3 2xl:flex-row">
          <Tray videos={tray} locked={locked} channels={state.channels} />
          <Card className="min-w-0 flex-1 overflow-x-auto p-4">
            <div className="grid min-w-[900px] gap-2" style={{ gridTemplateColumns: "150px repeat(7, minmax(0, 1fr))" }}>
              <div />
              {days.map((d, i) => (
                <div key={i} className="text-center">
                  <Mono>{i === 0 ? "Today" : format(d, "EEE")}</Mono>
                  <div className="tnum text-xs text-text-faint">{format(d, "MMM d")}</div>
                </div>
              ))}
              {rows.length === 0 ? <p className="col-span-8 rounded-md border border-dashed border-border px-3 py-6 text-center text-sm text-text-muted">No channels yet. Each channel gets its own row here.</p> : null}
              {rows.map((c) => (
                <React.Fragment key={c.id}>
                  <div className="flex items-center gap-2.5 py-2">
                    <ChannelMark channel={c} size={26} />
                    <div className="min-w-0">
                      <div className="truncate text-sm font-medium">{c.name}</div>
                      <div className="text-xs text-text-faint">{c.time} ET</div>
                    </div>
                  </div>
                  {days.map((d) => {
                    const key = format(d, "yyyy-MM-dd");
                    return <Slot key={key} channel={c} day={key} video={at(c.id, key)} dragging={dragging} />;
                  })}
                </React.Fragment>
              ))}
            </div>
          </Card>
        </div>
        <DragOverlay dropAnimation={{ duration: 220, easing: "cubic-bezier(0.16, 1, 0.3, 1)" }}>
          {dragging ? <Chip video={dragging} channel={state.channels.find((c) => c.id === dragging.channelId) ?? STUDIO_CHANNEL} overlay /> : null}
        </DragOverlay>
      </DndContext>
    </>
  );
}

function Tray({ videos, locked, channels }: { videos: Video[]; locked: Video[]; channels: Channel[] }) {
  const { setNodeRef, isOver } = useDroppable({ id: TRAY });
  const ch = (id: string) => channels.find((c) => c.id === id) ?? STUDIO_CHANNEL;
  return (
    <Card ref={setNodeRef} className={cn("flex flex-col gap-2 p-4 2xl:w-72 2xl:shrink-0", isOver && "border-accent ring-2 ring-accent/40")}>
      <div className="flex items-center gap-2 text-sm font-semibold"><CalendarPlus className="size-4 text-accent" /> Ready to schedule</div>
      <p className="text-xs text-text-muted">Approved videos without a day. Drag one into its channel's row.</p>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 2xl:flex 2xl:max-h-[520px] 2xl:flex-col 2xl:overflow-y-auto">
        {videos.map((v) => <DraggableChip key={v.id} video={v} channel={ch(v.channelId)} />)}
        {videos.length === 0 ? <p className="rounded-md border border-dashed border-border px-3 py-4 text-center text-xs text-text-faint">Empty. Approve videos in Review queue.</p> : null}
      </div>
      {locked.length ? (
        <>
          <Mono className="mt-2">Still in review</Mono>
          {locked.map((v) => (
            <div key={v.id} className="flex items-center gap-2 rounded-md border border-dashed border-border px-2.5 py-2 text-xs text-text-faint">
              <Lock className="size-3.5 shrink-0" /> <span className="truncate">{v.title}</span>
            </div>
          ))}
        </>
      ) : null}
    </Card>
  );
}

function Slot({ channel, day, video, dragging }: { channel: Channel; day: string; video?: Video; dragging: Video | null }) {
  const { setNodeRef, isOver } = useDroppable({ id: `${channel.id}|${day}` });
  const fits = dragging?.channelId === channel.id;
  return (
    <div
      ref={setNodeRef}
      className={cn(
        "flex min-h-[76px] items-stretch rounded-md border border-transparent p-1 transition-[background-color,border-color,opacity] duration-200",
        !video && "border-dashed border-border bg-control/40",
        dragging && fits && "border-dashed border-accent-border bg-accent-subtle/50",
        dragging && !fits && "opacity-40",
        isOver && fits && "border-solid border-accent bg-accent-subtle shadow-[0_0_18px_color-mix(in_oklab,var(--accent-9)_35%,transparent)]",
        isOver && !fits && "border-danger",
      )}
    >
      {video ? <DraggableChip video={video} channel={channel} compact /> : <span className="m-auto text-[11px] text-text-faint">{isOver && fits ? "Drop here" : "Open"}</span>}
    </div>
  );
}

function DraggableChip({ video, channel, compact }: { video: Video; channel: Channel; compact?: boolean }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: video.id });
  return (
    <div ref={setNodeRef} {...attributes} {...listeners} aria-label={`${video.title}. Press space to pick up, arrows to move, space to drop.`} className={cn("w-full cursor-grab touch-none active:cursor-grabbing", isDragging && "opacity-30")}>
      <Chip video={video} channel={channel} compact={compact} />
    </div>
  );
}

function Chip({ video, channel, compact, overlay }: { video: Video; channel: Channel; compact?: boolean; overlay?: boolean }) {
  return (
    <div
      className={cn("flex h-full items-center gap-2 rounded-md border border-border bg-surface px-2 py-1.5 text-left transition-shadow hover:border-border-strong", overlay && "neon w-60 rotate-[-2deg] bg-[var(--glass-hover)] shadow-lg backdrop-blur-xl")}
      style={{ borderLeft: `3px solid ${channel.color}` }}
    >
      {compact ? null : <span className="h-10 w-[22px] shrink-0 rounded-sm" style={{ background: `linear-gradient(160deg, ${video.tint[0]}, ${video.tint[1]})` }} aria-hidden />}
      <div className="min-w-0">
        <div className={cn("font-medium leading-tight", compact ? "line-clamp-2 text-xs" : "truncate text-sm")}>{video.title}</div>
        <div className="truncate text-[11px] text-text-faint">{compact ? video.length : `${channel.name} · ${video.length}`}</div>
      </div>
    </div>
  );
}
