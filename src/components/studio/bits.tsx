"use client";
import * as React from "react";
import { GripVertical } from "lucide-react";
import { KeyboardSensor, PointerSensor, TouchSensor, useSensor, useSensors } from "@dnd-kit/core";
import { sortableKeyboardCoordinates } from "@dnd-kit/sortable";
import { cn } from "@/lib/utils";
import type { Channel, Video } from "@/lib/studio/types";

/** Pointer, touch (press and hold) and keyboard (space, arrows, space) all drag. */
export function useDragSensors() {
  return useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
}

export function ChannelMark({ channel, size = 28 }: { channel: Channel; size?: number }) {
  return (
    <span className="grid shrink-0 place-items-center rounded-md font-bold text-white" style={{ width: size, height: size, fontSize: size * 0.45, background: channel.color, boxShadow: `0 0 14px color-mix(in oklab, ${channel.color} 45%, transparent)` }} aria-hidden>
      {channel.name[0]}
    </span>
  );
}

/** Placeholder 9:16 frame in the video's two colours until real thumbnails exist. */
export function VideoThumb({ video, width = 96, className }: { video: Video; width?: number; className?: string }) {
  return (
    <div className={cn("relative flex shrink-0 items-end justify-end overflow-hidden rounded-md p-1.5", className)} style={{ width, aspectRatio: "9 / 16", background: `linear-gradient(160deg, ${video.tint[0]}, ${video.tint[1]})` }}>
      <span className="tnum rounded-sm bg-black/40 px-1.5 py-0.5 font-mono text-[10px] text-white">{video.length}</span>
    </div>
  );
}

export const DragHandle = React.forwardRef<HTMLButtonElement, React.ButtonHTMLAttributes<HTMLButtonElement> & { label: string }>(function DragHandle({ label, className, ...props }, ref) {
  return (
    <button ref={ref} type="button" aria-label={label} title="Drag to move" className={cn("cursor-grab touch-none rounded-md p-1 text-text-faint transition-colors hover:bg-control hover:text-text active:cursor-grabbing", className)} {...props}>
      <GripVertical className="size-4" />
    </button>
  );
});

export function Mono({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("font-mono text-[11px] uppercase tracking-[0.08em] text-text-muted", className)}>{children}</div>;
}
