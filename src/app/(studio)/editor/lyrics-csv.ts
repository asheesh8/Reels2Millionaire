import type { LyricLine } from "@/lib/studio/types";

/**
 * Lyrics as a spreadsheet: line,start,end,original,english. Times are seconds on the reel's timeline.
 * Files start with a UTF-8 BOM so Excel and Numbers keep Hindi and other scripts intact.
 * The studio only ever fills line numbers and times; the words come from Ashish.
 */
export const CSV_HEADER = ["line", "start", "end", "original", "english"];

const cell = (v: string) => (/[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
const num = (v: number | null) => (v == null ? "" : String(Math.round(v * 100) / 100));

export function toCsv(lines: LyricLine[]): string {
  const rows = [CSV_HEADER.join(",")].concat(lines.map((l, i) => [String(i + 1), num(l.start), num(l.end), cell(l.top), cell(l.bottom)].join(",")));
  return "﻿" + rows.join("\r\n") + "\r\n";
}

/** RFC 4180-ish parser: quoted cells, doubled quotes, commas and line breaks inside quotes; also accepts ; or tab as the separator. */
function rows(text: string): string[][] {
  const src = text.replace(/^﻿/, "");
  const first = src.split(/\r?\n/, 1)[0] ?? "";
  const sep = first.includes(",") ? "," : first.includes(";") ? ";" : first.includes("\t") ? "\t" : ",";
  const out: string[][] = []; let row: string[] = []; let cur = ""; let q = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (q) {
      if (c === '"') { if (src[i + 1] === '"') { cur += '"'; i++; } else q = false; }
      else cur += c;
    } else if (c === '"') q = true;
    else if (c === sep) { row.push(cur); cur = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(cur); out.push(row); row = []; cur = "";
    } else cur += c;
  }
  if (cur !== "" || row.length) { row.push(cur); out.push(row); }
  return out.filter((r) => r.some((x) => x.trim() !== ""));
}

/** Seconds from "12.5", "12,5" (European decimal) or "0:12.5". Empty = untimed. */
function time(v: string): number | null | "bad" {
  const s = v.trim().replace(",", ".");
  if (!s) return null;
  const m = /^(?:(\d+):)?(\d+(?:\.\d+)?)$/.exec(s);
  if (!m) return "bad";
  const t = (m[1] ? Number(m[1]) * 60 : 0) + Number(m[2]);
  return t >= 0 && t <= 3600 ? Math.round(t * 100) / 100 : "bad";
}

export type CsvResult = { lines: LyricLine[]; errors: string[]; filled: number; timed: number };

export function parseCsv(text: string, newId: () => string): CsvResult {
  const all = rows(text);
  const errors: string[] = [];
  if (!all.length) return { lines: [], errors: ["The file is empty."], filled: 0, timed: 0 };
  const head = all[0].map((h) => h.trim().toLowerCase());
  const hasHeader = head.includes("start") || head.includes("original");
  const col = (name: string, fallback: number) => (hasHeader && head.includes(name) ? head.indexOf(name) : fallback);
  const [iS, iE, iO, iEn] = [col("start", 1), col("end", 2), col("original", 3), col("english", 4)];
  const body = hasHeader ? all.slice(1) : all;
  const lines: LyricLine[] = [];
  body.forEach((r, k) => {
    const rowNo = k + (hasHeader ? 2 : 1);
    if (r.length < 4) { errors.push(`Row ${rowNo}: expected 5 columns (line, start, end, original, english), found ${r.length}.`); return; }
    const s = time(r[iS] ?? ""), e = time(r[iE] ?? "");
    if (s === "bad") errors.push(`Row ${rowNo}: start "${r[iS]}" isn't a time in seconds.`);
    if (e === "bad") errors.push(`Row ${rowNo}: end "${r[iE]}" isn't a time in seconds.`);
    const start = s === "bad" ? null : s, end = e === "bad" ? null : e;
    if (start != null && end != null && end <= start) errors.push(`Row ${rowNo}: end (${end}) is not after start (${start}).`);
    const top = (r[iO] ?? "").trim().slice(0, 200), bottom = (r[iEn] ?? "").trim().slice(0, 200);
    if (!top && !bottom && start == null) return; // a fully empty row
    lines.push({ id: newId(), top, bottom, start, end: end != null && start != null && end > start ? end : null });
  });
  return { lines, errors, filled: lines.filter((l) => l.top || l.bottom).length, timed: lines.filter((l) => l.start != null).length };
}
