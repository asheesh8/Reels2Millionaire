"use client";
import * as React from "react";
import Link from "next/link";
import { Download, Film, Music, Play } from "lucide-react";
import { cn, relative as timeAgo } from "@/lib/utils";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page";
import { Empty } from "@/components/ui/empty";
import { Chip } from "@/components/ui/badge";
import { Segmented } from "@/components/ui/tabs";
import { Mono } from "@/components/studio/bits";
import { ClipPlayer } from "@/components/studio/clip-player";
import { getClips } from "@/lib/studio/actions";
import type { Clip } from "@/lib/studio/types";

const SOURCE: Record<string, string> = { mac: "Mac", kaggle: "Kaggle", hybrid: "Final", veo: "Veo", codex: "Codex", edit: "Edit", other: "Other" };
const FRESH_MS = 15 * 60_000;
type Show = "all" | "clip" | "video";

export default function Clips() {
  const [clips, setClips] = React.useState<Clip[]>([]);
  const [loaded, setLoaded] = React.useState(false);
  const [show, setShow] = React.useState<Show>("all");
  const [source, setSource] = React.useState<string>("all");
  const [pick, setPick] = React.useState<string | null>(null);
  const top = React.useRef<HTMLDivElement>(null);

  // /clips?c=<id> opens that clip (links from the editor's exports).
  React.useEffect(() => {
    const c = new URLSearchParams(window.location.search).get("c");
    if (c) setPick(c);
  }, []);

  const pull = React.useCallback(() => getClips().then(setClips).catch(() => {}).finally(() => setLoaded(true)), []);
  React.useEffect(() => {
    pull();
    const t = setInterval(() => document.visibilityState === "visible" && pull(), 10_000);
    return () => clearInterval(t);
  }, [pull]);

  const sources = React.useMemo(() => [...new Set(clips.map((c) => c.source))], [clips]);
  const list = clips.filter((c) => (show === "all" || c.kind === show) && (source === "all" || c.source === source));
  // Newest first, grouped by job (the job with the newest render comes first).
  const groups = React.useMemo(() => {
    const m = new Map<string, Clip[]>();
    for (const c of list) m.set(c.jobId, [...(m.get(c.jobId) ?? []), c]);
    return [...m.entries()];
  }, [list]);
  const ordered = groups.flatMap(([, cs]) => cs);
  const current = ordered.find((c) => c.id === pick) ?? ordered[0];
  const idx = current ? ordered.indexOf(current) : -1;
  const go = (d: number) => {
    const next = ordered[(idx + d + ordered.length) % ordered.length];
    if (next) setPick(next.id);
  };
  const open = (c: Clip) => {
    setPick(c.id);
    top.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <>
      <PageHeader title="Clips" description="Every shot and full video, the moment it renders. Scrub, step frame by frame, slow it down." />
      {loaded && clips.length === 0 ? (
        <Card><Empty icon={Film} title="No clips yet" body="When your Mac or Kaggle finishes a shot, the sync app uploads a copy and it appears here within a minute." /></Card>
      ) : (
        <div className="flex flex-col gap-4">
          {current ? (
            <div ref={top} className="grid scroll-mt-4 gap-4 lg:grid-cols-[minmax(0,1fr)_260px]">
              <Card className="p-3 sm:p-4">
                <ClipPlayer key={current.id} src={current.src} fps={current.fps} width={current.width} height={current.height} onPrev={ordered.length > 1 ? () => go(-1) : undefined} onNext={ordered.length > 1 ? () => go(1) : undefined} />
              </Card>
              <Card className="flex flex-col gap-3 p-4 text-sm lg:self-start">
                <div>
                  <div className="font-medium">{title(current)}</div>
                  <div className="text-text-muted">{current.jobId}</div>
                </div>
                <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-text-muted">
                  <dt>Made by</dt><dd className="text-text">{SOURCE[current.source] ?? current.source}</dd>
                  <dt>Rendered</dt><dd className="text-text">{timeAgo(current.renderedAt)}</dd>
                  {current.duration ? (<><dt>Length</dt><dd><Mono>{current.duration.toFixed(2)} s</Mono></dd></>) : null}
                  {current.fps ? (<><dt>Frame rate</dt><dd><Mono>{Math.round(current.fps * 100) / 100} fps</Mono></dd></>) : null}
                  {current.width ? (<><dt>Size</dt><dd><Mono>{current.width}×{current.height}</Mono></dd></>) : null}
                </dl>
                <p className="border-t border-border pt-3 text-xs leading-relaxed text-text-faint">
                  Keys: Space play · ← → one frame · Shift+← → one second · J slow-mo · , . speed
                </p>
                <div className="flex flex-wrap gap-3 text-xs">
                  {current.kind === "video" && !current.id.includes("/exports/") ? <Link href={`/editor?clip=${encodeURIComponent(current.id)}`} className="flex items-center gap-1 text-accent-text hover:underline"><Music className="size-3" /> Song and lyrics</Link> : null}
                  <a href={`${current.src}&dl=1`} className="flex items-center gap-1 text-accent-text hover:underline"><Download className="size-3" /> Download</a>
                </div>
                <p className="text-xs text-text-faint">This is a lighter web copy. The full quality file stays on your Mac.</p>
              </Card>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center gap-2">
            <Segmented<Show> value={show} onChange={setShow} options={[{ value: "all", label: "All" }, { value: "clip", label: "Shots" }, { value: "video", label: "Full videos" }]} />
            {sources.length > 1 ? (
              <Segmented value={source} onChange={setSource} options={[{ value: "all", label: "Everyone" }, ...sources.map((s) => ({ value: s, label: SOURCE[s] ?? s }))]} />
            ) : null}
          </div>

          {groups.map(([job, cs]) => (
            <section key={job} className="flex flex-col gap-2">
              <h2 className="flex items-baseline gap-2 text-sm font-medium">{job}<span className="font-mono text-[11px] text-text-faint">{cs.length}</span></h2>
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-6 xl:grid-cols-8">
                {cs.map((c) => (
                  <button key={c.id} type="button" onClick={() => open(c)} className={cn("group flex flex-col gap-1 rounded-md p-1 text-left transition-colors hover:bg-surface-hover", current?.id === c.id && "bg-accent-subtle ring-1 ring-accent")}>
                    <div className="relative aspect-[9/16] w-full overflow-hidden rounded-sm bg-black/80">
                      {c.poster ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={c.poster} alt="" loading="lazy" className="size-full object-cover" />
                      ) : (
                        <div className="grid size-full place-items-center text-white/50"><Play className="size-5" /></div>
                      )}
                      {Date.now() - Date.parse(c.renderedAt) < FRESH_MS ? <span className="absolute left-1 top-1 rounded-sm bg-accent px-1 text-[10px] font-medium text-on-accent">NEW</span> : null}
                      {c.duration ? <span className="absolute bottom-1 right-1 rounded-sm bg-black/70 px-1 font-mono text-[10px] text-white">{c.duration.toFixed(1)}s</span> : null}
                    </div>
                    <div className="truncate text-xs font-medium">{title(c)}</div>
                    <div className="flex items-center gap-1"><Chip className="shrink-0 whitespace-nowrap">{SOURCE[c.source] ?? c.source}</Chip><span className="truncate text-[11px] text-text-faint">{timeAgo(c.renderedAt)}</span></div>
                  </button>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </>
  );
}

function title(c: Clip) {
  if (c.kind === "video") return "Full video";
  if (c.label) return c.label;
  return c.shot ? `Shot ${c.shot}` : c.id.split("/").pop() ?? c.id;
}
