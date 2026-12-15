"use client";
import * as React from "react";
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, Loader2, Pause, Play, Repeat, SkipBack, SkipForward, Volume2, VolumeX } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * A player made for checking animation: the whole clip loads first (they're
 * small web copies), so scrubbing and frame stepping are instant.
 * Keys: Space play/pause · ←/→ one frame · Shift+←/→ one second · J/K/L slow/pause/play · , . speed.
 */
const SPEEDS = [0.1, 0.25, 0.5, 1, 1.5, 2];

export function ClipPlayer({ src, fps = 24, autoPlay = true, className, onPrev, onNext, width, height }: { src: string; fps?: number | null; autoPlay?: boolean; className?: string; onPrev?: () => void; onNext?: () => void; width?: number | null; height?: number | null }) {
  const ratio = width && height ? width / height : 9 / 16;
  const video = React.useRef<HTMLVideoElement>(null);
  const [url, setUrl] = React.useState<string | null>(null);
  const [progress, setProgress] = React.useState(0);
  const [error, setError] = React.useState<string>();
  const [t, setT] = React.useState(0);
  const [dur, setDur] = React.useState(0);
  const [playing, setPlaying] = React.useState(false);
  const [speed, setSpeed] = React.useState(1);
  const [loop, setLoop] = React.useState(true);
  const [muted, setMuted] = React.useState(true);
  const frame = 1 / (fps && fps > 0 ? fps : 24);

  // Download the whole clip, then play it from memory.
  React.useEffect(() => {
    let objectUrl: string | null = null;
    const ctrl = new AbortController();
    setUrl(null);
    setProgress(0);
    setError(undefined);
    (async () => {
      try {
        const res = await fetch(src, { signal: ctrl.signal });
        if (!res.ok || !res.body) throw new Error(res.status === 401 ? "Signed out. Sign in again." : "Couldn't load this clip.");
        const total = Number(res.headers.get("content-length")) || 0;
        const reader = res.body.getReader();
        const parts: Uint8Array[] = [];
        let got = 0;
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          parts.push(value);
          got += value.length;
          if (total) setProgress(got / total);
        }
        objectUrl = URL.createObjectURL(new Blob(parts as BlobPart[], { type: "video/mp4" }));
        setUrl(objectUrl);
      } catch (e) {
        if (!ctrl.signal.aborted) setError((e as Error).message);
      }
    })();
    return () => {
      ctrl.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [src]);

  const v = () => video.current;
  const seek = React.useCallback((to: number) => {
    const el = video.current;
    if (!el) return;
    el.currentTime = Math.max(0, Math.min(el.duration || 0, to));
    setT(el.currentTime);
  }, []);
  const step = React.useCallback((frames: number) => {
    const el = video.current;
    if (!el) return;
    el.pause();
    seek(el.currentTime + frames * frame);
  }, [frame, seek]);
  const toggle = React.useCallback(() => {
    const el = video.current;
    if (!el) return;
    if (el.paused) void el.play();
    else el.pause();
  }, []);
  const setRate = React.useCallback((r: number) => {
    setSpeed(r);
    if (video.current) video.current.playbackRate = r;
  }, []);

  // Smooth time readout while playing.
  React.useEffect(() => {
    if (!playing) return;
    let raf = 0;
    const tick = () => {
      if (video.current) setT(video.current.currentTime);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      const el = video.current;
      if (!el) return;
      if (e.key === " " || e.key === "k" || e.key === "K") { e.preventDefault(); toggle(); }
      else if (e.key === "ArrowLeft") { e.preventDefault(); if (e.shiftKey) seek(el.currentTime - 1); else step(-1); }
      else if (e.key === "ArrowRight") { e.preventDefault(); if (e.shiftKey) seek(el.currentTime + 1); else step(1); }
      else if (e.key === "j" || e.key === "J") { setRate(0.25); void el.play(); }
      else if (e.key === "l" || e.key === "L") { setRate(1); void el.play(); }
      else if (e.key === ",") setRate(SPEEDS[Math.max(0, SPEEDS.indexOf(speed) - 1)] ?? 1);
      else if (e.key === ".") setRate(SPEEDS[Math.min(SPEEDS.length - 1, SPEEDS.indexOf(speed) + 1)] ?? 1);
      else if (e.key === "Home") seek(0);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [seek, step, toggle, setRate, speed]);

  const fmt = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toFixed(2).padStart(5, "0")}`;
  const frameNo = Math.round(t / frame);

  return (
    <div className={cn("flex flex-col gap-3", className)}>
      <div className="relative mx-auto w-full overflow-hidden rounded-lg bg-black" style={{ aspectRatio: String(ratio), maxWidth: `min(100%, calc(70dvh * ${ratio}))` }}>
        {url ? (
          <video
            ref={video}
            src={url}
            playsInline
            autoPlay={autoPlay}
            loop={loop}
            muted={muted}
            onClick={toggle}
            onLoadedMetadata={(e) => { setDur(e.currentTarget.duration); e.currentTarget.playbackRate = speed; }}
            onPlay={() => setPlaying(true)}
            onPause={(e) => { setPlaying(false); setT(e.currentTarget.currentTime); }}
            onSeeked={(e) => setT(e.currentTarget.currentTime)}
            className="size-full object-contain"
          />
        ) : (
          <div className="absolute inset-0 grid place-items-center text-sm text-white/80">
            {error ? error : (<span className="flex items-center gap-2"><Loader2 className="size-4 animate-spin" /> Loading {Math.round(progress * 100)}%</span>)}
          </div>
        )}
      </div>

      <div className="flex items-center gap-3">
        <span className="tnum w-16 font-mono text-xs text-text-muted">{fmt(t)}</span>
        <input
          type="range"
          aria-label="Scrub"
          min={0}
          max={dur || 0}
          step={frame}
          value={Math.min(t, dur || 0)}
          disabled={!url}
          onChange={(e) => { v()?.pause(); seek(Number(e.target.value)); }}
          className="h-2 flex-1 cursor-pointer accent-[var(--accent-9)]"
        />
        <span className="tnum w-16 text-right font-mono text-xs text-text-muted">{fmt(dur)}</span>
      </div>

      <div className="flex flex-wrap items-center justify-center gap-1.5">
        {onPrev ? <Ctl label="Previous clip" onClick={onPrev}><SkipBack /></Ctl> : null}
        <Ctl label="Back 1 second (Shift+←)" onClick={() => seek(t - 1)} disabled={!url}><ChevronsLeft /></Ctl>
        <Ctl label="Back 1 frame (←)" onClick={() => step(-1)} disabled={!url}><ChevronLeft /></Ctl>
        <button type="button" onClick={toggle} disabled={!url} aria-label={playing ? "Pause" : "Play"} className="grid size-11 place-items-center rounded-full bg-accent text-on-accent shadow-[0_0_14px_var(--accent-9)] disabled:opacity-50 [&_svg]:size-5">
          {playing ? <Pause /> : <Play />}
        </button>
        <Ctl label="Forward 1 frame (→)" onClick={() => step(1)} disabled={!url}><ChevronRight /></Ctl>
        <Ctl label="Forward 1 second (Shift+→)" onClick={() => seek(t + 1)} disabled={!url}><ChevronsRight /></Ctl>
        {onNext ? <Ctl label="Next clip" onClick={onNext}><SkipForward /></Ctl> : null}
      </div>

      <div className="flex flex-wrap items-center justify-center gap-1.5 text-xs">
        {SPEEDS.map((r) => (
          <button key={r} type="button" onClick={() => setRate(r)} className={cn("rounded-full px-2.5 py-1 font-mono", speed === r ? "bg-accent text-on-accent" : "bg-control text-text-muted hover:text-text")}>{r}x</button>
        ))}
        <button type="button" onClick={() => setLoop(!loop)} className={cn("ml-2 flex items-center gap-1 rounded-full px-2.5 py-1", loop ? "bg-accent-subtle text-accent-text" : "bg-control text-text-muted")}><Repeat className="size-3.5" /> Loop</button>
        <button type="button" onClick={() => setMuted(!muted)} className={cn("flex items-center gap-1 rounded-full px-2.5 py-1", !muted ? "bg-accent-subtle text-accent-text" : "bg-control text-text-muted")}>{muted ? <VolumeX className="size-3.5" /> : <Volume2 className="size-3.5" />} Sound</button>
        <span className="ml-2 font-mono text-text-faint">frame {frameNo}</span>
      </div>
    </div>
  );
}

function Ctl({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled?: boolean; children: React.ReactNode }) {
  return (
    <button type="button" aria-label={label} title={label} onClick={onClick} disabled={disabled} className="grid size-9 place-items-center rounded-full bg-control text-text transition-colors hover:bg-surface-hover disabled:opacity-40 [&_svg]:size-4">
      {children}
    </button>
  );
}
