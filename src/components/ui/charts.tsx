"use client";
import * as React from "react";
import { cn } from "@/lib/utils";

import { smoothPath } from "./chart-math";
export { smoothPath };

/** Number that counts up once when it scrolls in. Falls back to the plain value. */
export function CountUp({ value, decimals, className }: { value: number; decimals?: number; className?: string }) {
  const [n, setN] = React.useState(value);
  const ref = React.useRef<HTMLSpanElement>(null);
  const dec = decimals ?? (Number.isInteger(value) ? 0 : 1);
  React.useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0;
    const start = performance.now();
    const from = value * 0.85; // never show 0: the real number is nearly there from the first frame
    setN(from);
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / 500);
      setN(from + (value - from) * (1 - Math.pow(1 - p, 3)));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    // rAF is throttled in background tabs; guarantee the final number lands.
    const done = setTimeout(() => setN(value), 700);
    return () => { cancelAnimationFrame(raf); clearTimeout(done); };
  }, [value]);
  return <span ref={ref} className={className}>{n.toLocaleString(undefined, { minimumFractionDigits: dec, maximumFractionDigits: dec })}</span>;
}

export type GlowSeries = { name: string; color: string; values: number[] };

/**
 * Hero area chart: smooth glowing line, gradient fill that fades to nothing,
 * draw-on animation, and a hover crosshair with a glass tooltip. Pure SVG.
 */
export function GlowArea({ series, labels, height = 220, format = (v: number) => v.toLocaleString(), className }: { series: GlowSeries[]; labels: string[]; height?: number; format?: (v: number) => string; className?: string }) {
  const id = React.useId().replace(/:/g, "");
  const W = 720, H = height, M = { t: 14, r: 12, b: 24, l: 12 };
  const n = labels.length;
  const [hover, setHover] = React.useState<number | null>(null);
  if (n < 2) return null;
  const max = Math.max(1, ...series.flatMap((s) => s.values)) * 1.12;
  const x = (i: number) => M.l + (i / (n - 1)) * (W - M.l - M.r);
  const y = (v: number) => H - M.b - (v / max) * (H - M.t - M.b);
  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    setHover(Math.max(0, Math.min(n - 1, Math.round((((e.clientX - r.left) / r.width) * W - M.l) / ((W - M.l - M.r) / (n - 1))))));
  };
  const labelAt = [0, Math.floor(n / 4), Math.floor(n / 2), Math.floor((3 * n) / 4), n - 1];
  return (
    <figure className={cn("relative m-0", className)}>
      <svg viewBox={`0 0 ${W} ${H}`} className="block w-full touch-pan-y overflow-visible" role="img" aria-label={series.map((s) => s.name).join(", ")} onPointerMove={onMove} onPointerLeave={() => setHover(null)}>
        <defs>
          {series.map((s, k) => (
            <React.Fragment key={s.name}>
              <linearGradient id={`${id}f${k}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={s.color} stopOpacity="0.45" />
                <stop offset="100%" stopColor={s.color} stopOpacity="0" />
              </linearGradient>
              <linearGradient id={`${id}s${k}`} x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor={s.color} stopOpacity="0.55" />
                <stop offset="55%" stopColor={s.color} />
                <stop offset="100%" stopColor="#fff" stopOpacity="0.95" />
              </linearGradient>
            </React.Fragment>
          ))}
          <filter id={`${id}g`} x="-10%" y="-40%" width="120%" height="180%"><feGaussianBlur stdDeviation="4" /></filter>
        </defs>
        {[0.25, 0.5, 0.75].map((t) => (
          <line key={t} x1={M.l} x2={W - M.r} y1={H - M.b - t * (H - M.t - M.b)} y2={H - M.b - t * (H - M.t - M.b)} stroke="var(--glass-border)" strokeDasharray="2 6" />
        ))}
        {series.map((s, k) => {
          const pts = s.values.map((v, i) => [x(i), y(v)] as [number, number]);
          const line = smoothPath(pts);
          return (
            <g key={s.name}>
              <path d={`${line}L${x(n - 1)},${H - M.b}L${x(0)},${H - M.b}Z`} fill={`url(#${id}f${k})`} style={{ animation: "fade-in 900ms var(--ease) 200ms both" }} />
              <path d={line} fill="none" stroke={s.color} strokeWidth={6} opacity={0.6} filter={`url(#${id}g)`} pathLength={1} strokeDasharray={1} style={{ animation: "draw 1600ms var(--ease-out) both" }} />
              <path d={line} fill="none" stroke={`url(#${id}s${k})`} strokeWidth={2.25} strokeLinecap="round" pathLength={1} strokeDasharray={1} style={{ animation: "draw 1600ms var(--ease-out) both" }} />
              {hover === null ? <circle cx={pts[n - 1]![0]} cy={pts[n - 1]![1]} r={4} fill="#fff" stroke={s.color} strokeWidth={2} style={{ animation: "fade-in 800ms 2400ms both", filter: `drop-shadow(0 0 6px ${s.color})` }} /> : null}
            </g>
          );
        })}
        {labelAt.map((i, j) => (
          <text key={j} x={x(i)} y={H - 6} fontSize={11} className="font-mono" fill="var(--neutral-10)" textAnchor={i === 0 ? "start" : i === n - 1 ? "end" : "middle"}>{labels[i]}</text>
        ))}
        {hover !== null ? (
          <g>
            <line x1={x(hover)} x2={x(hover)} y1={M.t} y2={H - M.b} stroke="var(--glass-border-strong)" />
            {series.map((s) => <circle key={s.name} cx={x(hover)} cy={y(s.values[hover]!)} r={5} fill="#fff" stroke={s.color} strokeWidth={2.5} style={{ filter: `drop-shadow(0 0 8px ${s.color})` }} />)}
          </g>
        ) : null}
      </svg>
      {hover !== null ? (
        <div role="status" className="glass pointer-events-none absolute top-0 z-10 min-w-28 -translate-x-1/2 rounded-md px-3 py-2 text-xs" style={{ left: `clamp(60px, ${(x(hover) / W) * 100}%, calc(100% - 60px))` }}>
          <div className="mb-1 font-mono text-[10px] uppercase tracking-wider text-text-muted">{labels[hover]}</div>
          {series.map((s) => (
            <div key={s.name} className="flex items-center justify-between gap-4">
              <span className="flex items-center gap-1.5 text-text-muted"><i className="size-2 rounded-full" style={{ background: s.color, boxShadow: `0 0 8px ${s.color}` }} />{s.name}</span>
              <b className="tnum text-text">{format(s.values[hover]!)}</b>
            </div>
          ))}
        </div>
      ) : null}
      {series.length > 1 ? (
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-text-muted">
          {series.map((s) => <span key={s.name} className="inline-flex items-center gap-1.5"><i className="size-2 rounded-full" style={{ background: s.color, boxShadow: `0 0 8px ${s.color}` }} />{s.name}</span>)}
        </div>
      ) : null}
    </figure>
  );
}

/** Glowing column chart with grow-in and per-bar hover. */
export function GlowBars({ data, height = 160, color = "var(--c1, #6f8cff)", format = (v: number) => String(v) }: { data: { label: string; value: number }[]; height?: number; color?: string; format?: (v: number) => string }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <div className="flex items-end gap-2" style={{ height }} role="img" aria-label="Bar chart">
      {data.map((d, i) => (
        <div key={d.label} className="group relative flex h-full flex-1 flex-col justify-end" title={`${d.label}: ${format(d.value)}`}>
          <span className="tnum pointer-events-none absolute -top-5 left-1/2 -translate-x-1/2 text-[11px] text-text opacity-0 transition-opacity group-hover:opacity-100">{format(d.value)}</span>
          <div className="origin-bottom rounded-t-md transition-[filter] duration-200 group-hover:brightness-125" style={{ height: `${(d.value / max) * 100}%`, minHeight: 3, background: `linear-gradient(180deg, ${color}, color-mix(in oklab, ${color} 15%, transparent))`, boxShadow: `0 0 18px color-mix(in oklab, ${color} 50%, transparent)`, animation: `grow-y 1400ms var(--ease-out) ${i * 110}ms both` }} />
          <span className="mt-1.5 truncate text-center font-mono text-[10px] text-text-muted">{d.label}</span>
        </div>
      ))}
    </div>
  );
}

/** Radial gauge / ring: a glowing arc with the value in the middle. */
export function Ring({ value, max = 100, label, sub, size = 132, color = "var(--accent-9)" }: { value: number; max?: number; label: React.ReactNode; sub?: React.ReactNode; size?: number; color?: string }) {
  const r = size / 2 - 10, c = 2 * Math.PI * r, p = Math.max(0, Math.min(1, value / max));
  const id = React.useId().replace(/:/g, "");
  return (
    <div className="relative inline-grid place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90 overflow-visible" aria-hidden>
        <defs><filter id={id}><feGaussianBlur stdDeviation="5" /></filter></defs>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--glass-border)" strokeWidth={9} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={9} strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - p)} filter={`url(#${id})`} opacity={0.7} style={{ transition: "stroke-dashoffset 2.2s var(--ease-out)" }} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={9} strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - p)} style={{ transition: "stroke-dashoffset 2.2s var(--ease-out)" }} />
      </svg>
      <div className="absolute text-center">
        <div className="tnum font-serif text-2xl leading-none text-text">{label}</div>
        {sub ? <div className="mt-1 text-[11px] text-text-muted">{sub}</div> : null}
      </div>
    </div>
  );
}

const DONUT_COLORS = ["var(--accent-9)", "#b07cff", "#34e0a1", "#ffc46b", "#ff7a9c", "#5fd4ff"];

/** Glowing donut with the total in the middle and a legend beside it. */
export function Donut({ parts, total, label = "total", size = 168 }: { parts: { label: string; value: number }[]; total?: number; label?: string; size?: number }) {
  const sum = total ?? parts.reduce((a, p) => a + p.value, 0);
  const id = React.useId().replace(/:/g, "");
  const r = size / 2 - 14, c = 2 * Math.PI * r;
  let acc = 0;
  const gap = parts.length > 1 ? 4 : 0;
  return (
    <div className="flex flex-wrap items-center gap-6">
      <div className="relative shrink-0" style={{ width: size, height: size }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90 overflow-visible" role="img" aria-label={parts.map((p) => `${p.label} ${p.value}`).join(", ")}>
          <defs><filter id={id}><feGaussianBlur stdDeviation="6" /></filter></defs>
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--glass-border)" strokeWidth={14} />
          {[true, false].map((glow) =>
            (acc = 0) === 0 && parts.map((p, i) => {
              const len = sum ? (p.value / sum) * c : 0;
              const el = (
                <circle key={`${glow}${p.label}`} cx={size / 2} cy={size / 2} r={r} fill="none" stroke={DONUT_COLORS[i % DONUT_COLORS.length]} strokeWidth={14} strokeLinecap="round"
                  strokeDasharray={`${Math.max(0, len - gap)} ${c}`} strokeDashoffset={-acc} filter={glow ? `url(#${id})` : undefined} opacity={glow ? 0.55 : 1}
                  style={{ animation: "fade-in 1500ms var(--ease) both" }} />
              );
              acc += len;
              return el;
            }),
          )}
        </svg>
        <div className="absolute inset-0 grid place-items-center text-center">
          <div><div className="tnum font-serif text-3xl leading-none"><CountUp value={sum} /></div><div className="mt-1 text-[11px] text-text-muted">{label}</div></div>
        </div>
      </div>
      <ul className="grid min-w-[140px] flex-1 gap-2 text-sm">
        {parts.map((p, i) => (
          <li key={p.label} className="flex items-center gap-2.5">
            <i className="size-2.5 rounded-full" style={{ background: DONUT_COLORS[i % DONUT_COLORS.length], boxShadow: `0 0 10px ${DONUT_COLORS[i % DONUT_COLORS.length]}` }} />
            <span className="flex-1 truncate text-text-muted">{p.label}</span>
            <span className="tnum font-medium">{p.value}</span>
            <span className="tnum w-9 text-right text-xs text-text-faint">{sum ? Math.round((p.value / sum) * 100) : 0}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
