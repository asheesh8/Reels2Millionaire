"use client";
import * as React from "react";
import { Hand, ListRestart, Pencil, Trash2, Type } from "lucide-react";
import { cn } from "@/lib/utils";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { timedLyrics, type LyricLine, type Lyrics } from "@/lib/studio/types";
import { clock } from "./audio";

/** Same look as the Mac's export: native-script line on top, English in smaller italics below. */
export const LYRIC_TOP_FONT = 'Baskerville, "Kohinoor Devanagari", "ITF Devanagari", "Noto Serif Devanagari", Georgia, serif';
export const LYRIC_BOTTOM_FONT = 'Georgia, "Times New Roman", serif';
const FADE = 0.35;

/** Shows the line under the playhead over the video preview. Sizes are in container units so it matches 1080x1920. */
export function LyricOverlay({ lyrics, t }: { lyrics: Lyrics; t: number }) {
  const lines = React.useMemo(() => timedLyrics(lyrics.lines), [lyrics.lines]);
  const l = lines.find((x) => t >= x.start && t < x.end);
  if (!l) return null;
  const opacity = Math.max(0, Math.min(1, (t - l.start) / FADE, (l.end - t) / FADE));
  return (
    <div
      className="pointer-events-none absolute inset-x-[7%] flex flex-col items-center gap-[0.8cqw] text-center"
      style={{ opacity, [lyrics.pos === "low" ? "bottom" : "top"]: lyrics.pos === "low" ? "22%" : "12%" }}
    >
      {l.top ? (
        <span style={{ fontFamily: LYRIC_TOP_FONT, fontWeight: 600, fontSize: "5.4cqw", lineHeight: 1.25, color: "#FFF6E5", textShadow: "0 0.2cqw 1cqw rgba(0,0,0,.7), 0 0 0.3cqw rgba(0,0,0,.6)" }}>{l.top}</span>
      ) : null}
      {l.bottom ? (
        <span style={{ fontFamily: LYRIC_BOTTOM_FONT, fontStyle: "italic", fontSize: "3.7cqw", lineHeight: 1.3, color: "#F6DFB2", textShadow: "0 0.2cqw 0.9cqw rgba(0,0,0,.75), 0 0 0.3cqw rgba(0,0,0,.6)" }}>{l.bottom}</span>
      ) : null}
    </div>
  );
}

const newId = () => Math.random().toString(36).slice(2, 10);

/**
 * Turns pasted text into line pairs. Either "original | English" on one line, or blocks separated by
 * blank lines where the first line is the original and the next is the English.
 */
export function parseLyrics(text: string): LyricLine[] {
  const raw = text.replace(/\r/g, "").split("\n").map((x) => x.trim());
  const make = (top: string, bottom: string): LyricLine => ({ id: newId(), top: top.slice(0, 200), bottom: bottom.slice(0, 200), start: null, end: null });
  if (raw.some((x) => x.includes(" | "))) {
    return raw.filter(Boolean).map((x) => {
      const [a, ...b] = x.split(" | ");
      return make(a.trim(), b.join(" | ").trim());
    });
  }
  const blocks: string[][] = [];
  let cur: string[] = [];
  for (const x of raw) {
    if (!x) { if (cur.length) blocks.push(cur); cur = []; } else cur.push(x);
  }
  if (cur.length) blocks.push(cur);
  // No blank lines at all: read it as original / English, alternating.
  const groups = blocks.length === 1 && blocks[0].length > 2 ? [blocks[0]] : blocks;
  return groups.flatMap((b) => {
    const out: LyricLine[] = [];
    for (let i = 0; i < b.length; i += 2) out.push(make(b[i], b[i + 1] ?? ""));
    return out;
  });
}

const serialize = (lines: LyricLine[]) => lines.map((l) => (l.bottom ? `${l.top}\n${l.bottom}` : l.top)).join("\n\n");

export function LyricsCard({ lyrics, setLyrics, now, playing }: { lyrics: Lyrics; setLyrics: React.Dispatch<React.SetStateAction<Lyrics>>; now: React.RefObject<number>; playing: boolean }) {
  const [editingText, setEditing] = React.useState(false);
  const [text, setText] = React.useState("");
  const editing = editingText || lyrics.lines.length === 0;

  const lines = lyrics.lines;
  const nextUntimed = lines.findIndex((l) => l.start == null);
  const at = () => Math.round((now.current ?? 0) * 100) / 100;
  const patch = (id: string, p: Partial<LyricLine>) => setLyrics((x) => ({ ...x, lines: x.lines.map((l) => (l.id === id ? { ...l, ...p } : l)) }));

  const tap = React.useCallback(() => {
    setLyrics((x) => {
      const i = x.lines.findIndex((l) => l.start == null);
      if (i < 0) return x;
      const t = Math.round((now.current ?? 0) * 100) / 100;
      return { ...x, lines: x.lines.map((l, j) => (j === i ? { ...l, start: t } : l)) };
    });
  }, [setLyrics, now]);
  const endHere = React.useCallback(() => {
    setLyrics((x) => {
      const t = Math.round((now.current ?? 0) * 100) / 100;
      const live = timedLyrics(x.lines).filter((l) => l.start < t).pop();
      if (!live) return x;
      return { ...x, lines: x.lines.map((l) => (l.id === live.id ? { ...l, end: t } : l)) };
    });
  }, [setLyrics, now]);

  // T times the next line, E ends the one showing (handy for instrumental gaps).
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || e.metaKey || e.ctrlKey) return;
      if (e.key === "t" || e.key === "T") { e.preventDefault(); tap(); }
      else if (e.key === "e" || e.key === "E") { e.preventDefault(); endHere(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [tap, endHere]);

  return (
    <Card className="flex flex-col gap-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-1.5 text-sm font-medium"><Type className="size-3.5" /> Lyrics on screen</h2>
          <p className="text-xs text-text-muted">Paste the lyrics and the English yourself, then tap along to time them. They only go on the video when you export with lyrics.</p>
        </div>
        <div className="flex items-center gap-1 rounded-md bg-control p-0.5 text-xs">
          {(["high", "low"] as const).map((p) => (
            <button key={p} type="button" onClick={() => setLyrics((x) => ({ ...x, pos: p }))} className={cn("rounded px-2 py-1", lyrics.pos === p ? "bg-surface text-text shadow-sm" : "text-text-muted")}>
              {p === "high" ? "Top" : "Bottom"}
            </button>
          ))}
        </div>
      </div>

      {editing ? (
        <div className="flex flex-col gap-2">
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={8}
            placeholder={"Paste here. One pair per block:\n\nfirst line in the song's language\nits English line\n\nnext line in the song's language\nits English line\n\n(or one per line: original | English)"}
            className="w-full resize-y rounded-md border border-border bg-control px-3 py-2 text-sm leading-relaxed outline-none focus:border-accent"
            style={{ fontFamily: LYRIC_TOP_FONT }}
          />
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="primary" disabled={!text.trim()} onClick={() => { setLyrics((x) => ({ ...x, lines: parseLyrics(text) })); setEditing(false); }}>Use these lines</Button>
            {lines.length ? <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>Cancel</Button> : null}
          </div>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="primary" onClick={tap} disabled={nextUntimed < 0}><Hand className="size-3.5" /> {nextUntimed < 0 ? "All lines timed" : `Tap line ${nextUntimed + 1} (T)`}</Button>
            <Button size="sm" onClick={endHere}>End line here (E)</Button>
            <Button size="sm" variant="ghost" onClick={() => setLyrics((x) => ({ ...x, lines: x.lines.map((l) => ({ ...l, start: null, end: null })) }))}><ListRestart className="size-3.5" /> Clear times</Button>
            <Button size="sm" variant="ghost" onClick={() => { setText(serialize(lines)); setEditing(true); }}><Pencil className="size-3.5" /> Edit text</Button>
            <span className="text-xs text-text-faint">{playing ? "Tap as each line starts." : "Play the video, then tap as each line starts."}</span>
          </div>
          <ol className="flex max-h-80 flex-col divide-y divide-border overflow-y-auto rounded-md border border-border text-sm">
            {lines.map((l, i) => (
              <li key={l.id} className={cn("flex items-start gap-2 px-2 py-1.5", i === nextUntimed && "bg-accent-subtle")}>
                <span className="w-5 shrink-0 pt-1 text-right font-mono text-[11px] text-text-faint">{i + 1}</span>
                <div className="flex min-w-0 flex-1 flex-col">
                  <input value={l.top} onChange={(e) => patch(l.id, { top: e.target.value })} aria-label={`Line ${i + 1}`} className="bg-transparent outline-none" style={{ fontFamily: LYRIC_TOP_FONT }} />
                  <input value={l.bottom} onChange={(e) => patch(l.id, { bottom: e.target.value })} aria-label={`Line ${i + 1} English`} placeholder="English" className="bg-transparent text-xs italic text-text-muted outline-none" />
                </div>
                <button type="button" onClick={() => patch(l.id, { start: at() })} title="Start at the playhead" className="shrink-0 rounded px-1.5 py-0.5 font-mono text-[11px] text-text-muted hover:bg-surface-hover">
                  {l.start != null ? clock(l.start) : "set"}
                </button>
                <span className="shrink-0 pt-0.5 font-mono text-[11px] text-text-faint">{l.end != null ? `→ ${clock(l.end)}` : ""}</span>
                <button type="button" onClick={() => setLyrics((x) => ({ ...x, lines: x.lines.filter((y) => y.id !== l.id) }))} aria-label={`Delete line ${i + 1}`} className="shrink-0 p-1 text-text-faint hover:text-danger"><Trash2 className="size-3.5" /></button>
              </li>
            ))}
          </ol>
        </>
      )}
    </Card>
  );
}
