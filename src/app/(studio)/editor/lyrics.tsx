"use client";
import * as React from "react";
import { ClipboardPaste, Download, FileSpreadsheet, Hand, ListRestart, Pencil, Trash2, Type } from "lucide-react";
import { toCsv } from "./lyrics-csv";
import type { CsvNote } from "./editor";
import { cn } from "@/lib/utils";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { timedLyrics, type LyricLine, type Lyrics } from "@/lib/studio/types";
import { clock } from "./audio";

/**
 * Glow Lyrics: the same look and maths as the Mac's export renderer (tools/studio-sync/lyric_glow.swift).
 * Sizes are in container units of the 1080-wide video (1cqw = 10.8px): lyric 84px, English 44px, 14px gap.
 * Fonts: Baloo 2 / Poppins when present, otherwise the rounded and geometric faces every Mac has.
 */
export const LYRIC_TOP_FONT = '"Baloo 2", "Arial Rounded MT Bold", "Kohinoor Devanagari", "Noto Sans Devanagari", sans-serif';
export const LYRIC_BOTTOM_FONT = 'Poppins, "Avenir Next", "Helvetica Neue", sans-serif';
const ENTER = 0.3, EXIT = 0.35, EN_DELAY = 0.35, EN_DUR = 0.45;
const ease = (x: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);
const px = (v: number) => `${(v / 10.8).toFixed(3)}cqw`;
/** Word start times spread evenly over the first 70% of the line, at most 0.38 s apart (same as wordStarts in lyric_glow.swift). */
export function wordStarts(n: number, s: number, e: number) {
  const step = Math.min(0.38, (0.7 * (e - s)) / Math.max(n, 1));
  return Array.from({ length: n }, (_, i) => s + i * step);
}
/** The glow stack; k breathes 0.9-1.0 and is boosted while a word is entering. */
export function glowShadow(k: number, tint: [number, number, number]) {
  const [r, g, b] = tint;
  return [
    `0 0 ${px(8)} rgba(255,255,255,${Math.min(1, 0.95 * k)})`,
    `0 0 ${px(22)} rgba(255,236,210,${Math.min(1, 0.8 * k)})`,
    `0 0 ${px(48)} rgba(${r},${g},${b},${Math.min(1, 0.6 * k)})`,
    `0 ${px(4)} ${px(14)} rgba(90,25,45,.55)`,
    `0 ${px(1)} ${px(3)} rgba(90,25,45,.5)`,
  ].join(", ");
}

/** Shows the line under the playhead over the video preview, words easing in one by one. */
export function LyricOverlay({ lyrics, t }: { lyrics: Lyrics; t: number }) {
  const lines = React.useMemo(() => timedLyrics(lyrics.lines).filter((l) => l.top || l.bottom), [lyrics.lines]);
  const live = lines.filter((x) => t >= x.start && t < x.end + EXIT);
  if (!live.length) return null;
  const tint = lyrics.tint ?? [255, 170, 120];
  const k = 0.9 + 0.1 * Math.sin(t * 2.2);
  return (
    <>
      {live.map((l) => {
        const x = Math.min(1, Math.max(0, (t - l.end) / EXIT));
        const words = l.top.split(" ").filter(Boolean);
        const starts = wordStarts(words.length, l.start, l.end);
        const q2 = ease((t - l.start - EN_DELAY) / EN_DUR);
        return (
          <div
            key={l.id}
            className="pointer-events-none absolute flex flex-col items-center text-center text-white"
            style={{
              left: "11%", right: "11%", gap: px(14),
              [lyrics.pos === "low" ? "bottom" : "top"]: lyrics.pos === "low" ? "22%" : "12%",
              opacity: 1 - x, filter: x > 0 ? `blur(${px(8 * x)})` : undefined, transform: `translateY(-${px(12 * x)})`,
            }}
          >
            {words.length ? (
              <div style={{ fontFamily: LYRIC_TOP_FONT, fontWeight: 800, fontSize: px(84), lineHeight: 1.18 }}>
                {words.map((w, i) => {
                  const p = (t - starts[i]) / ENTER;
                  const q = ease(p);
                  return (
                    <React.Fragment key={i}>
                      {i ? " " : null}
                      <span
                        style={{
                          display: "inline-block", opacity: q,
                          filter: q < 1 ? `blur(${px(8 * (1 - q))})` : undefined,
                          transform: `translateY(${px(14 * (1 - q))}) scale(${0.9 + 0.1 * q})`,
                          textShadow: glowShadow(k * (1 + 0.6 * (1 - q)), tint),
                        }}
                      >{w}</span>
                    </React.Fragment>
                  );
                })}
              </div>
            ) : null}
            {l.bottom ? (
              <div
                style={{
                  fontFamily: LYRIC_BOTTOM_FONT, fontWeight: 600, fontSize: px(44), lineHeight: 1.25, opacity: 0.95 * q2,
                  filter: q2 < 1 ? `blur(${px(6 * (1 - q2))})` : undefined, textShadow: glowShadow(k * 0.7, tint),
                }}
              >{l.bottom}</div>
            ) : null}
          </div>
        );
      })}
    </>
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

const serialize = (lines: LyricLine[]) => lines.filter((l) => l.top || l.bottom).map((l) => (l.bottom ? `${l.top}\n${l.bottom}` : l.top)).join("\n\n");

/** Pasted lines fill the existing lines in order and keep their timing (the studio pre-times empty slots); extras are added untimed. */
export function fillLines(existing: LyricLine[], pasted: LyricLine[]): LyricLine[] {
  if (!existing.some((l) => l.start != null)) return pasted;
  const out = existing.map((l, i) => (pasted[i] ? { ...l, top: pasted[i].top, bottom: pasted[i].bottom } : l));
  return out.concat(pasted.slice(existing.length));
}

export function LyricsCard({ lyrics, setLyrics, now, playing, name, reel, note: csvNote, onCsv }: { lyrics: Lyrics; setLyrics: React.Dispatch<React.SetStateAction<Lyrics>>; now: React.RefObject<number>; playing: boolean; name?: string; reel: string; note: CsvNote | null; onCsv: (files: File[]) => void }) {
  const [pasting, setPasting] = React.useState(false);
  const [over, setOver] = React.useState(false);
  const csvInput = React.useRef<HTMLInputElement>(null);
  const downloadCsv = () => {
    const blob = new Blob([toCsv(lyrics.lines)], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `${name || "lyrics"}-lyrics.csv`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  const [text, setText] = React.useState("");
  const editing = pasting;
  const setEditing = setPasting;
  const hasWords = lyrics.lines.some((l) => l.top || l.bottom);
  const pick = (list: FileList | null | undefined) => { const f = Array.from(list ?? []); if (f.length) { setPasting(false); onCsv(f); } };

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
          <p className="text-xs text-text-muted">For {reel}. They only go on the video when you export with lyrics.</p>
        </div>
        <div className="flex items-center gap-1 rounded-md bg-control p-0.5 text-xs" aria-label="Where the lyrics sit">
          {(["high", "low"] as const).map((p) => (
            <button key={p} type="button" onClick={() => setLyrics((x) => ({ ...x, pos: p }))} className={cn("rounded px-2 py-1", lyrics.pos === p ? "bg-surface text-text shadow-sm" : "text-text-muted")}>
              {p === "high" ? "Top" : "Bottom"}
            </button>
          ))}
        </div>
      </div>

      <input ref={csvInput} type="file" accept=".csv,text/csv,text/plain" multiple hidden onChange={(e) => { pick(e.target.files); e.target.value = ""; }} />
      <div
        role="button"
        tabIndex={0}
        onClick={() => csvInput.current?.click()}
        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); csvInput.current?.click(); } }}
        onDragOver={(e) => { if (e.dataTransfer.types.includes("Files")) { e.preventDefault(); e.stopPropagation(); setOver(true); } }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); e.stopPropagation(); setOver(false); pick(e.dataTransfer.files); }}
        className={cn(
          "flex cursor-pointer flex-col items-center gap-1.5 rounded-lg border-2 border-dashed px-4 text-center transition-colors",
          hasWords ? "py-3" : "py-6",
          over ? "border-accent bg-accent-subtle" : "border-border hover:border-accent hover:bg-surface-hover",
        )}
      >
        <FileSpreadsheet className={cn("text-accent", hasWords ? "size-5" : "size-7")} />
        <div className="text-sm font-medium">{hasWords ? "Drop a new CSV here to replace these lyrics" : "Drop this reel's lyrics CSV here"}</div>
        <div className="text-xs text-text-muted">or click to pick the file. You can drop all your reel CSVs at once.</div>
      </div>

      {!hasWords ? (
        <ol className="grid gap-2 text-sm sm:grid-cols-3">
          <li className="flex flex-col gap-1.5 rounded-md bg-control px-3 py-2.5">
            <span className="flex items-center gap-2 font-medium"><Step n={1} /> Get the CSV</span>
            <span className="text-xs text-text-muted">{lines.some((l) => l.start != null) ? "It already has the line numbers and times." : "Columns: line, start, end, original, english. Times can stay empty; you tap them in later."}</span>
            <Button size="sm" className="mt-auto w-fit" onClick={downloadCsv}><Download className="size-3.5" /> Download CSV</Button>
          </li>
          <li className="flex flex-col gap-1.5 rounded-md bg-control px-3 py-2.5">
            <span className="flex items-center gap-2 font-medium"><Step n={2} /> Type the words</span>
            <span className="text-xs text-text-muted">Open it in Numbers, Excel or Google Sheets. Song words go in <b>original</b>, English in <b>english</b>. Leave the times alone.</span>
          </li>
          <li className="flex flex-col gap-1.5 rounded-md bg-control px-3 py-2.5">
            <span className="flex items-center gap-2 font-medium"><Step n={3} /> Save and drop it</span>
            <span className="text-xs text-text-muted">Save as CSV (in Excel pick <b>CSV UTF-8</b>), then drop it in the box above.</span>
          </li>
        </ol>
      ) : null}

      {csvNote ? (
        <div className={cn("rounded-md px-3 py-2 text-xs", csvNote.ok ? "bg-accent-subtle text-accent-text" : "bg-danger/10 text-danger")}>
          {csvNote.text}
          {csvNote.errors.length ? <ul className="mt-1 list-disc pl-4 text-danger">{csvNote.errors.slice(0, 6).map((e) => <li key={e}>{e}</li>)}{csvNote.errors.length > 6 ? <li>…and {csvNote.errors.length - 6} more</li> : null}</ul> : null}
        </div>
      ) : null}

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
            <Button size="sm" variant="primary" disabled={!text.trim()} onClick={() => { setLyrics((x) => ({ ...x, lines: fillLines(x.lines, parseLyrics(text)) })); setEditing(false); }}>{lines.some((l) => l.start != null) ? "Fill the timed lines" : "Use these lines"}</Button>
            <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>Cancel</Button>
          </div>
        </div>
      ) : lines.length === 0 ? (
        <button type="button" onClick={() => setEditing(true)} className="flex w-fit items-center gap-1.5 text-xs text-text-muted hover:text-text"><ClipboardPaste className="size-3.5" /> Or paste the words instead</button>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="primary" onClick={tap} disabled={nextUntimed < 0}><Hand className="size-3.5" /> {nextUntimed < 0 ? "All lines timed" : `Tap line ${nextUntimed + 1} (T)`}</Button>
            <Button size="sm" onClick={endHere}>End line here (E)</Button>
            <Button size="sm" variant="ghost" onClick={() => setLyrics((x) => ({ ...x, lines: x.lines.map((l) => ({ ...l, start: null, end: null })) }))}><ListRestart className="size-3.5" /> Clear times</Button>
            <Button size="sm" variant="ghost" onClick={() => { setText(serialize(lines)); setEditing(true); }}><Pencil className="size-3.5" /> {hasWords ? "Edit text" : "Paste all"}</Button>
            {hasWords ? <Button size="sm" variant="ghost" onClick={downloadCsv}><Download className="size-3.5" /> CSV</Button> : null}
            <span className="text-xs text-text-faint">{playing ? "Tap as each line starts." : "Play the video, then tap as each line starts."}</span>
          </div>
          <ol className="flex max-h-80 flex-col divide-y divide-border overflow-y-auto rounded-md border border-border text-sm">
            {lines.map((l, i) => (
              <li key={l.id} className={cn("flex items-start gap-2 px-2 py-1.5", i === nextUntimed && "bg-accent-subtle")}>
                <span className="w-5 shrink-0 pt-1 text-right font-mono text-[11px] text-text-faint">{i + 1}</span>
                <div className="flex min-w-0 flex-1 flex-col">
                  <input value={l.top} onChange={(e) => patch(l.id, { top: e.target.value })} aria-label={`Line ${i + 1}`} placeholder={`Line ${i + 1}: paste the words`} className="bg-transparent outline-none placeholder:text-text-faint" style={{ fontFamily: LYRIC_TOP_FONT }} />
                  <input value={l.bottom} onChange={(e) => patch(l.id, { bottom: e.target.value })} aria-label={`Line ${i + 1} English`} placeholder="English (if the song isn't in English)" className="bg-transparent text-xs italic text-text-muted outline-none placeholder:text-text-faint" />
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

function Step({ n }: { n: number }) {
  return <span className="grid size-5 shrink-0 place-items-center rounded-full bg-accent text-[11px] font-semibold text-on-accent">{n}</span>;
}
