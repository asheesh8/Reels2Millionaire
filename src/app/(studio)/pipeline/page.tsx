"use client";
import * as React from "react";
import { AlertTriangle, Check, Loader2 } from "lucide-react";
import { DndContext, closestCenter, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { restrictToVerticalAxis } from "./restrict";
import { CSS } from "@dnd-kit/utilities";
import { cn } from "@/lib/utils";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page";
import { ChannelMark, DragHandle, Mono, useDragSensors } from "@/components/studio/bits";
import { useStudio } from "@/lib/studio/store";
import { STAGES, type Job, type StageState } from "@/lib/studio/types";

const GRID = { gridTemplateColumns: "28px 28px minmax(180px, 1.4fr) repeat(6, minmax(92px, 1fr))" };

export default function Pipeline() {
  const { state, dispatch } = useStudio();
  const sensors = useDragSensors();
  const onEnd = (e: DragEndEvent) => {
    if (e.over && e.active.id !== e.over.id) dispatch({ type: "moveJob", from: String(e.active.id), to: String(e.over.id) });
  };
  return (
    <>
      <PageHeader title="Pipeline" description="Tonight's run on your Mac, in order. Drag a video up to make it first; the Mac works top to bottom, so the top ones are surest to be ready by morning." />
      <Card className="overflow-x-auto p-4">
        <div className="grid min-w-[900px] items-center gap-x-2 gap-y-2" style={GRID}>
          <span />
          <Mono>#</Mono>
          <Mono>Video</Mono>
          {STAGES.map((s) => <Mono key={s} className="text-center">{s}</Mono>)}
        </div>
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onEnd} modifiers={[restrictToVerticalAxis]}>
          <SortableContext items={state.jobs.map((j) => j.id)} strategy={verticalListSortingStrategy}>
            <ol className="mt-2 grid min-w-[900px] gap-2">
              {state.jobs.map((j, i) => <Row key={j.id} job={j} index={i} />)}
            </ol>
            {state.jobs.length === 0 ? <p className="mt-4 min-w-[900px] rounded-md border border-dashed border-border px-3 py-6 text-center text-sm text-text-muted">Nothing queued for tonight yet.</p> : null}
          </SortableContext>
        </DndContext>
      </Card>
      <p className="mt-3 text-xs text-text-faint">Stage names follow the plan so far; they change once the generation stack is picked.</p>
    </>
  );
}

function Row({ job, index }: { job: Job; index: number }) {
  const { state } = useStudio();
  const ch = state.channels.find((c) => c.id === job.channelId)!;
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: job.id });
  return (
    <li ref={setNodeRef} style={{ ...GRID, transform: CSS.Translate.toString(transform), transition }} className={cn("grid items-center gap-x-2 rounded-md py-1.5", isDragging && "relative z-10 bg-[var(--glass-hover)] shadow-lg ring-2 ring-accent")}>
      <DragHandle ref={setActivatorNodeRef} label={`Move ${job.title}`} {...attributes} {...listeners} />
      <span className="tnum font-mono text-sm text-text-faint">{index + 1}</span>
      <div className="flex min-w-0 items-center gap-2.5">
        <ChannelMark channel={ch} size={24} />
        <div className="min-w-0">
          <div className="truncate text-sm font-medium">{job.title}</div>
          <div className="truncate text-xs text-text-faint">{job.note ?? ch.name}</div>
        </div>
      </div>
      {job.stages.map((s, i) => <Cell key={i} state={s} />)}
    </li>
  );
}

function Cell({ state }: { state: StageState }) {
  const map = {
    done: { cls: "bg-success-subtle text-success", label: "Done", icon: <Check className="size-3.5" /> },
    running: { cls: "bg-accent-subtle text-accent-text neon", label: "Running", icon: <Loader2 className="size-3.5 animate-spin" /> },
    waiting: { cls: "bg-control text-text-faint", label: "Waiting", icon: null },
    flag: { cls: "bg-warning-subtle text-warning", label: "Red flag", icon: <AlertTriangle className="size-3.5" /> },
  }[state];
  return <div className={cn("flex items-center justify-center gap-1 rounded-md px-2 py-2 text-xs font-medium", map.cls)}>{map.icon}{map.label}</div>;
}
