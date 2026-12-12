import * as React from "react";
import { cn } from "@/lib/utils";
import { smoothPath } from "@/components/ui/chart-math";

/** A glowing trend line for stat tiles. Pure SVG, no library. */
export function Sparkline({ values, className, tone = "neutral", width = 96, height = 32 }: { values: number[]; className?: string; tone?: "neutral" | "success" | "danger" | "accent"; width?: number; height?: number }) {
  const id = React.useId().replace(/:/g, "");
  if (values.length < 2) return null;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const step = width / (values.length - 1);
  const pts = values.map((v, i) => [i * step, height - 3 - ((v - min) / span) * (height - 8)] as [number, number]);
  const d = smoothPath(pts);
  const color = tone === "success" ? "var(--success)" : tone === "danger" ? "var(--danger)" : tone === "accent" ? "var(--accent-9)" : "oklch(0.75 0.15 275)";
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className={cn("shrink-0 overflow-visible", className)} aria-hidden>
      <defs>
        <linearGradient id={`${id}a`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={color} stopOpacity=".4" /><stop offset="1" stopColor={color} stopOpacity="0" /></linearGradient>
        <filter id={`${id}g`}><feGaussianBlur stdDeviation="2.5" /></filter>
      </defs>
      <path d={`${d} L${width},${height} L0,${height} Z`} fill={`url(#${id}a)`} />
      <path d={d} fill="none" stroke={color} strokeWidth={3} opacity={0.7} filter={`url(#${id}g)`} />
      <path d={d} fill="none" stroke={color} strokeWidth={1.75} strokeLinecap="round" pathLength={1} strokeDasharray={1} style={{ animation: "draw 1200ms var(--ease-out) both" }} />
      <circle cx={pts[pts.length - 1]![0]} cy={pts[pts.length - 1]![1]} r={2.5} fill="#fff" />
    </svg>
  );
}
