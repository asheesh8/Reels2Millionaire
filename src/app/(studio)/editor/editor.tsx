"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { upload } from "@vercel/blob/client";
import { Check, Download, Link2, Loader2, Music, Pause, Play, Plus, Trash2, Upload } from "lucide-react";
import { cn, relative as timeAgo } from "@/lib/utils";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page";
import { Empty } from "@/components/ui/empty";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/components/ui/toast";
import { addTrack, addYouTube, deleteTrack, getClips, getEditor, getExports, getTracks, requestExport, saveEdit, saveLyrics } from "@/lib/studio/actions";
import { DEFAULT_MUSIC, EMPTY_LYRICS, timedLyrics, type Clip, type Export, type Lyrics, type MusicSettings, type Track } from "@/lib/studio/types";
import { LyricOverlay, LyricsCard } from "./lyrics";
import { parseCsv } from "./lyrics-csv";
import { useStudio } from "@/lib/studio/store";
import { clock, musicSpan, peaks, playMusic } from "./audio";
import { loadYouTube } from "./yt";
import { Input } from "@/components/ui/field";

/** Loads a whole private file into memory once. */
async function fetchAll(src: string, onProgress?: (p: number) => void, signal?: AbortSignal) {
  const res = await fetch(src, { signal });
  if (!res.ok || !res.body) throw new Error(res.status === 401 ? "Signed out. Sign in again." : "Couldn't load it.");
  const total = Number(res.headers.get("content-length")) || 0;
  const reader = res.body.getReader();
  const parts: Uint8Array[] = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    got += value.length;
    if (total) onProgress?.(got / total);
  }
  return new Blob(parts as BlobPart[]);
}

/** Only the finished full videos (the cut the team marked FINAL), never single shots, drafts or exports. */
const isFinished = (c: Clip) => c.kind === "video" && !c.id.includes("/exports/");
const reelNo = (jobId: string) => Number(/(\d+)$/.exec(jobId)?.[1] ?? NaN);
/** "lyrics-reel3-Araw-Araw.csv" or "full-video-03…" names reel 3. */
const reelInName = (name: string) => {
  const m = /full[-_ ]?video[-_ ]?(\d+)/i.exec(name) ?? /reel[-_ ]?(\d+)/i.exec(name);
  return m ? Number(m[1]) : null;
};
const newId = () => Math.random().toString(36).slice(2, 10);
export type CsvNote = { ok: boolean; text: string; errors: string[] };

export function Editor() {
  const params = useSearchParams();
  const router = useRouter();
  const toast = useToast();
  const [clips, setClips] = React.useState<Clip[]>([]);
  const [tracks, setTracks] = React.useState<Track[]>([]);
  const [loaded, setLoaded] = React.useState(false);
  const [trackId, setTrackId] = React.useState<string | null>(null);
  const [s, setS] = React.useState<MusicSettings>(DEFAULT_MUSIC);
  const [exports, setExports] = React.useState<Export[]>([]);
  const [ready, setReady] = React.useState(false); // edit loaded for this clip
  const [lyrics, setLyrics] = React.useState<Lyrics>(EMPTY_LYRICS);
  const [playing, setPlaying] = React.useState(false);
  const now = React.useRef(0); // the playhead, for tapping lyric times
  const onTime = React.useCallback((t: number) => { now.current = t; }, []);

  React.useEffect(() => {
    Promise.all([getClips(), getTracks()])
      .then(([c, t]) => { setClips(c.filter(isFinished).sort((a, b) => (reelNo(a.jobId) || 999) - (reelNo(b.jobId) || 999) || a.jobId.localeCompare(b.jobId))); setTracks(t); })
      .catch(() => {})
      .finally(() => setLoaded(true));
  }, []);

  const wanted = params.get("clip");
  const clip = clips.find((c) => c.id === wanted) ?? clips.find((c) => c.jobId === wanted) ?? clips[0];
  const { state: studio } = useStudio();
  const nameOf = React.useCallback((c: Clip) => {
    const title = studio.videos.find((v) => v.id === c.jobId)?.title;
    const n = reelNo(c.jobId);
    const reel = Number.isFinite(n) ? `Reel ${n}` : c.jobId;
    return title && !/^full video \d+$/i.test(title) ? `${reel} · ${title}` : reel;
  }, [studio.videos]);

  // Load the saved music settings for this video.
  React.useEffect(() => {
    if (!clip) return;
    setReady(false);
    getEditor(clip.id).then(({ edit, exports }) => {
      setTrackId(edit.trackId);
      setS(edit.settings);
      setLyrics(edit.lyrics);
      setExports(exports);
      setReady(true);
    }).catch(() => {});
  }, [clip?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Save a moment after each change.
  React.useEffect(() => {
    if (!ready || !clip) return;
    const t = setTimeout(() => void saveEdit(clip.id, trackId, s).catch(() => {}), 600);
    return () => clearTimeout(t);
  }, [s, trackId, ready, clip]);
  React.useEffect(() => {
    if (!ready || !clip) return;
    const t = setTimeout(() => void saveLyrics(clip.id, lyrics).catch(() => {}), 600);
    return () => clearTimeout(t);
  }, [lyrics, ready, clip]);

  // Watch exports while any is still rendering.
  React.useEffect(() => {
    if (!clip || !exports.some((e) => e.status === "queued" || e.status === "running")) return;
    const t = setInterval(() => getExports(clip.id).then(setExports).catch(() => {}), 5000);
    return () => clearInterval(t);
  }, [clip, exports]);

  // ------------------------------------------------------------ lyric CSVs
  const [csvNote, setCsvNote] = React.useState<CsvNote | null>(null);
  /** Each CSV goes to the reel its file name points at (lyrics-reel3-… is Reel 3), otherwise to the open reel. */
  async function importCsv(files: File[]) {
    if (!clip) return;
    const notes: CsvNote[] = [];
    let jumpTo: string | null = null;
    for (const f of files) {
      const n = reelInName(f.name);
      const target = (n != null ? clips.find((c) => reelNo(c.jobId) === n) : null) ?? clip;
      const label = nameOf(target);
      const r = parseCsv(await f.text(), newId);
      if (!r.lines.length) {
        notes.push({ ok: false, text: `Couldn't read ${f.name}.`, errors: r.errors.length ? r.errors : ["No rows with words or times."] });
        continue;
      }
      try {
        if (target.id === clip.id) setLyrics((x) => ({ ...x, lines: r.lines }));
        else {
          const { edit } = await getEditor(target.id);
          await saveLyrics(target.id, { ...edit.lyrics, lines: r.lines });
          if (files.length === 1) jumpTo = target.id;
        }
      } catch {
        notes.push({ ok: false, text: `Couldn't save ${f.name} to ${label}. Try again.`, errors: [] });
        continue;
      }
      const empty = r.lines.length - r.filled;
      notes.push({
        ok: !r.errors.length,
        text: `${label}: loaded ${r.lines.length} lines from ${f.name}. ${r.filled} have words${empty ? `, ${empty} are still empty` : ""}${r.timed < r.lines.length ? `, ${r.lines.length - r.timed} need timing (tap T)` : ""}.`,
        errors: r.errors.map((e) => `${f.name}: ${e}`),
      });
    }
    setCsvNote({ ok: notes.every((x) => x.ok), text: notes.map((x) => x.text).join(" "), errors: notes.flatMap((x) => x.errors) });
    if (jumpTo) router.replace(`/editor?clip=${encodeURIComponent(jumpTo)}`);
  }
  const isCsv = (f: File) => /\.(csv|tsv|txt)$/i.test(f.name) || f.type === "text/csv";

  // ------------------------------------------------------------ uploads
  const [uploading, setUploading] = React.useState<{ name: string; pct: number } | null>(null);
  const [dragging, setDragging] = React.useState(false);
  const fileInput = React.useRef<HTMLInputElement>(null);

  async function addFiles(files: FileList | File[]) {
    const list = Array.from(files).filter((f) => f.type.startsWith("audio/") || /\.(mp3|wav|m4a|aac|flac|ogg)$/i.test(f.name));
    if (!list.length) return toast.error("Drop MP3 or other audio files");
    for (const f of list) {
      try {
        setUploading({ name: f.name, pct: 0 });
        const safe = f.name.replace(/[^\w\-. ]/g, "_").replace(/^[^A-Za-z0-9]+/, "") || "song.mp3";
        const duration = await new Promise<number | null>((res) => {
          const a = new Audio();
          const url = URL.createObjectURL(f);
          a.preload = "metadata";
          a.onloadedmetadata = () => { res(Number.isFinite(a.duration) ? a.duration : null); URL.revokeObjectURL(url); };
          a.onerror = () => { res(null); URL.revokeObjectURL(url); };
          a.src = url;
        });
        const blob = await upload(`studio/music/${safe}`, f, {
          access: "private",
          handleUploadUrl: "/api/music/upload",
          contentType: f.type || "audio/mpeg",
          multipart: f.size > 8 * 1024 * 1024,
          onUploadProgress: (p) => setUploading({ name: f.name, pct: p.percentage }),
        });
        const next = await addTrack(blob.pathname, f.name, duration);
        setTracks(next);
        if (!trackId && next[0]) setTrackId(next[0].id);
        toast.success(`Added ${f.name}`);
      } catch (e) {
        toast.error(`Couldn't add ${f.name}: ${(e as Error).message}`);
      }
    }
    setUploading(null);
  }

  // Drop songs or lyric CSVs anywhere on the page.
  React.useEffect(() => {
    const over = (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes("Files")) return;
      e.preventDefault();
      setDragging(true);
    };
    const leave = (e: DragEvent) => { if (!e.relatedTarget) setDragging(false); };
    const drop = (e: DragEvent) => {
      if (!e.dataTransfer?.files.length) return;
      e.preventDefault();
      setDragging(false);
      const all = Array.from(e.dataTransfer.files);
      const csvs = all.filter(isCsv);
      const songs = all.filter((f) => !isCsv(f));
      if (csvs.length) void importCsv(csvs);
      if (songs.length) void addFiles(songs);
    };
    window.addEventListener("dragover", over);
    window.addEventListener("dragleave", leave);
    window.addEventListener("drop", drop);
    return () => { window.removeEventListener("dragover", over); window.removeEventListener("dragleave", leave); window.removeEventListener("drop", drop); };
  });

  const track = tracks.find((t) => t.id === trackId) ?? null;

  if (loaded && clips.length === 0) {
    return (
      <>
        <PageHeader title="Editor" description="Put a song and lyrics on a finished video, then export." />
        <Card><Empty icon={Music} title="No finished videos yet" body="When the team marks a video as final, it shows up here. Single shots stay on the Clips page." /></Card>
      </>
    );
  }

  return (
    <>
      <PageHeader title="Editor" description="Pick a finished video. Add a song, line up the hook, add lyrics, then export." />
      {clips.length ? (
        <div className="-mx-1 mb-5 flex gap-3 overflow-x-auto px-1 pb-2 pt-1" role="tablist" aria-label="Finished videos">
          {clips.map((c) => {
            const on = c.id === clip?.id;
            const n = reelNo(c.jobId);
            const title = studio.videos.find((v) => v.id === c.jobId)?.title;
            return (
              <button key={c.id} type="button" role="tab" aria-selected={on} aria-label={nameOf(c)} onClick={() => router.replace(`/editor?clip=${encodeURIComponent(c.id)}`)}
                className={cn("group relative aspect-[9/16] w-24 shrink-0 overflow-hidden rounded-lg bg-black/80 text-left transition-[transform,box-shadow] duration-300 sm:w-28",
                  on ? "ring-2 ring-accent shadow-[0_0_24px_color-mix(in_oklab,var(--accent-9)_55%,transparent)]" : "opacity-80 hover:-translate-y-0.5 hover:opacity-100")}>
                {c.poster ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={c.poster} alt="" loading="lazy" className="absolute inset-0 size-full object-cover transition-transform duration-500 group-hover:scale-105" />
                ) : <Play className="absolute inset-0 m-auto size-4 text-white/50" />}
                <span className="absolute inset-x-0 bottom-0 flex flex-col bg-gradient-to-t from-black/85 via-black/50 to-transparent px-2 pb-2 pt-8 text-white">
                  <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-white/70">{Number.isFinite(n) ? `Reel ${n}` : c.jobId}</span>
                  {title && !/^full video \d+$/i.test(title) ? <span className="line-clamp-2 text-xs font-medium leading-snug">{title}</span> : null}
                </span>
                {on ? <span className="absolute right-1.5 top-1.5 size-2 rounded-full bg-accent shadow-[0_0_10px_var(--accent-9)]" /> : null}
              </button>
            );
          })}
        </div>
      ) : null}
      {dragging ? (
        <div className="pointer-events-none fixed inset-0 z-50 grid place-items-center bg-accent/15 backdrop-blur-sm">
          <div className="rounded-xl border-2 border-dashed border-accent bg-surface px-8 py-6 text-center text-sm">
            <Upload className="mx-auto mb-2 size-6 text-accent" />
            <div className="font-medium">Drop to add</div>
            <div className="mt-1 text-text-muted">Lyric CSVs go to their reel. MP3s go to your music.</div>
          </div>
        </div>
      ) : null}

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="flex min-w-0 flex-col gap-4">
          {clip ? <Stage key={clip.id} clip={clip} track={track} s={s} setS={setS} lyrics={lyrics} onTime={onTime} onPlayChange={setPlaying} /> : <Card className="h-64 animate-pulse" />}
          {clip && ready ? <LyricsCard key={`lyrics-${clip.id}`} lyrics={lyrics} setLyrics={setLyrics} now={now} playing={playing} name={clip.jobId} reel={nameOf(clip)} note={csvNote} onCsv={(f) => void importCsv(f)} /> : null}
          {clip ? (
            <ExportCard clip={clip} track={track} exports={exports} onQueued={setExports} timedLyrics={timedLyrics(lyrics.lines).filter((l) => l.top || l.bottom).length} />
          ) : null}
        </div>

        <Card className="flex flex-col gap-3 p-4 xl:self-start">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-medium">Your music</h2>
            <Button size="sm" onClick={() => fileInput.current?.click()}><Plus className="size-3.5" /> Add songs</Button>
            <input ref={fileInput} type="file" accept="audio/*,.mp3" multiple hidden onChange={(e) => { if (e.target.files) void addFiles(e.target.files); e.target.value = ""; }} />
          </div>
          <button type="button" onClick={() => fileInput.current?.click()} className="flex flex-col items-center gap-1 rounded-lg border border-dashed border-border px-4 py-5 text-center text-sm text-text-muted transition-colors hover:border-accent hover:text-text">
            <Upload className="size-5" />
            Drop MP3s here
            <span className="text-xs text-text-faint">Private to you. Only used for previews and exports.</span>
          </button>
          <YouTubeBox onAdded={(next) => { setTracks(next); if (next[0]) setTrackId(next[0].id); }} />
          {uploading ? (
            <div className="flex flex-col gap-1 text-xs text-text-muted">
              <span className="truncate">Uploading {uploading.name}</span>
              <div className="h-1.5 overflow-hidden rounded-full bg-control"><div className="h-full bg-accent transition-[width]" style={{ width: `${uploading.pct}%` }} /></div>
            </div>
          ) : null}
          <ul className="flex flex-col gap-1">
            {tracks.map((t) => (
              <TrackRow key={t.id} t={t} on={t.id === trackId} onUse={() => setTrackId(t.id === trackId ? null : t.id)} onDelete={async () => {
                setTracks(await deleteTrack(t.id));
                if (t.id === trackId) setTrackId(null);
              }} />
            ))}
          </ul>
          {loaded && tracks.length === 0 && !uploading ? <p className="text-xs text-text-faint">No songs yet.</p> : null}
        </Card>
      </div>
    </>
  );
}

function YouTubeBox({ onAdded }: { onAdded: (t: Track[]) => void }) {
  const toast = useToast();
  const [link, setLink] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const go = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!link.trim()) return;
    setBusy(true);
    try {
      const r = await addYouTube(link);
      if (r.error || !r.tracks) throw new Error(r.error ?? "Couldn't add it");
      onAdded(r.tracks);
      setLink("");
      toast.success("Added from YouTube");
    } catch (err) {
      toast.error((err as Error).message);
    }
    setBusy(false);
  };
  return (
    <form onSubmit={go} className="flex gap-1.5">
      <div className="relative flex-1">
        <Link2 className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-text-faint" />
        <Input value={link} onChange={(e) => setLink(e.target.value)} placeholder="Or paste a YouTube link" className="pl-8" aria-label="YouTube link" />
      </div>
      <Button type="submit" size="md" loading={busy}>Add</Button>
    </form>
  );
}

function TrackRow({ t, on, onUse, onDelete }: { t: Track; on: boolean; onUse: () => void; onDelete: () => void }) {
  const [sure, setSure] = React.useState(false);
  React.useEffect(() => {
    if (!sure) return;
    const x = setTimeout(() => setSure(false), 3000);
    return () => clearTimeout(x);
  }, [sure]);
  return (
    <li className={cn("flex items-center gap-2 rounded-md px-2 py-1.5", on ? "bg-accent-subtle" : "hover:bg-surface-hover")}>
      <button type="button" onClick={onUse} className="flex min-w-0 flex-1 items-center gap-2 text-left text-sm">
        <span className={cn("grid size-5 shrink-0 place-items-center rounded-full border", on ? "border-accent bg-accent text-on-accent" : "border-border")}>{on ? <Check className="size-3" /> : null}</span>
        <span className="min-w-0 flex-1 truncate">{t.youtubeId ? <span className="mr-1 rounded-sm bg-danger px-1 text-[10px] font-semibold text-white">YT</span> : null}{t.name}</span>
        {t.duration ? <span className="font-mono text-[11px] text-text-faint">{clock(t.duration).replace(/\.\d$/, "")}</span> : null}
      </button>
      <button type="button" onClick={() => (sure ? onDelete() : setSure(true))} aria-label={`Delete ${t.name}`} className={cn("shrink-0 rounded-sm p-1 text-xs", sure ? "bg-danger px-2 text-white" : "text-text-faint hover:text-danger")}>
        {sure ? "Delete?" : <Trash2 className="size-3.5" />}
      </button>
    </li>
  );
}

// ------------------------------------------------------------------ preview + timeline

function Stage({ clip, track, s, setS, lyrics, onTime, onPlayChange }: { clip: Clip; track: Track | null; s: MusicSettings; setS: React.Dispatch<React.SetStateAction<MusicSettings>>; lyrics: Lyrics; onTime: (t: number) => void; onPlayChange: (p: boolean) => void }) {
  const video = React.useRef<HTMLVideoElement>(null);
  const [videoUrl, setVideoUrl] = React.useState<string | null>(null);
  const [vProgress, setVProgress] = React.useState(0);
  const [dur, setDur] = React.useState(clip.duration ?? 0);
  const [t, setT] = React.useState(0);
  const [playing, setPlaying] = React.useState(false);
  const [song, setSong] = React.useState<{ id: string; buf: AudioBuffer; peaks: Float32Array } | null>(null);
  const [songState, setSongState] = React.useState<string | null>(null);
  const ctx = React.useRef<AudioContext | null>(null);
  const stop = React.useRef<() => void>(() => {});
  const yt = track?.youtubeId ?? null;
  const ytBox = React.useRef<HTMLDivElement>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const ytPlayer = React.useRef<any>(null);
  const [ytLen, setYtLen] = React.useState(0);
  const [ytReady, setYtReady] = React.useState(false);

  React.useEffect(() => {
    const ac = new AbortController();
    let url: string | null = null;
    fetchAll(clip.src, setVProgress, ac.signal).then((b) => { url = URL.createObjectURL(new Blob([b], { type: "video/mp4" })); setVideoUrl(url); }).catch(() => {});
    return () => { ac.abort(); if (url) URL.revokeObjectURL(url); };
  }, [clip.src]);

  const audio = () => (ctx.current ??= new AudioContext());
  React.useEffect(() => { onTime(t); }, [t, onTime]);
  React.useEffect(() => { onPlayChange(playing); }, [playing, onPlayChange]);

  // Load and decode the chosen song.
  React.useEffect(() => {
    if (!track || track.youtubeId) { setSong(null); setSongState(null); return; }
    if (song?.id === track.id) return;
    const ac = new AbortController();
    setSongState("Loading song 0%");
    fetchAll(track.src, (p) => setSongState(`Loading song ${Math.round(p * 100)}%`), ac.signal)
      .then((b) => b.arrayBuffer())
      .then((ab) => audio().decodeAudioData(ab))
      .then((buf) => { setSong({ id: track.id, buf, peaks: peaks(buf) }); setSongState(null); })
      .catch((e) => { if (!ac.signal.aborted) setSongState(`Couldn't load the song: ${(e as Error).message}`); });
    return () => ac.abort();
  }, [track?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const buf = song && track && song.id === track.id ? song.buf : null;

  // A YouTube song plays through YouTube's own player, kept in step with the video.
  React.useEffect(() => {
    if (!yt || !ytBox.current) return;
    let dead = false;
    setYtReady(false);
    setYtLen(0);
    const host = document.createElement("div");
    ytBox.current.replaceChildren(host);
    loadYouTube().then((YT) => {
      if (dead) return;
      ytPlayer.current = new YT.Player(host, {
        videoId: yt,
        width: "100%",
        height: "100%",
        playerVars: { controls: 0, disablekb: 1, playsinline: 1, rel: 0, modestbranding: 1 },
        events: {
          onReady: (e: { target: { getDuration: () => number } }) => { if (!dead) { setYtLen(e.target.getDuration() || 0); setYtReady(true); } },
        },
      });
    }).catch(() => {});
    return () => {
      dead = true;
      try { ytPlayer.current?.destroy(); } catch {}
      ytPlayer.current = null;
    };
  }, [yt]);

  React.useEffect(() => {
    if (!yt || !ytReady) return;
    const p = ytPlayer.current;
    const tick = () => {
      const v = video.current;
      if (!v || !p?.getPlayerState) return;
      const len = ytLen || p.getDuration?.() || 3600;
      const sp = musicSpan(s, v.duration || dur, len);
      const vt = v.currentTime;
      const playingNow = p.getPlayerState() === 1;
      if (!v.paused && sp.ok && vt >= sp.a && vt < sp.b) {
        let level = s.volume;
        if (sp.fadeIn > 0 && vt < sp.a + sp.fadeIn) level *= (vt - sp.a) / sp.fadeIn;
        if (sp.fadeOut > 0 && vt > sp.b - sp.fadeOut) level *= (sp.b - vt) / sp.fadeOut;
        p.setVolume(Math.round(Math.max(0, Math.min(1, level)) * 100));
        const want = s.songAt0 + vt;
        if (!playingNow) { p.seekTo(want, true); p.playVideo(); }
        else if (Math.abs(p.getCurrentTime() - want) > 0.35) p.seekTo(want, true);
      } else if (playingNow) p.pauseVideo();
    };
    const t = setInterval(tick, 200);
    tick();
    return () => clearInterval(t);
  }, [yt, ytReady, ytLen, s, dur, playing]);

  // (Re)start the song whenever playback or the music settings change.
  const restart = React.useCallback(() => {
    stop.current();
    stop.current = () => {};
    const v = video.current;
    if (!v || v.paused || !buf) return;
    stop.current = playMusic(audio(), buf, s, v.duration || dur, v.currentTime);
  }, [buf, s, dur]);
  React.useEffect(() => { restart(); }, [restart]);
  React.useEffect(() => () => stop.current(), []);

  React.useEffect(() => {
    if (!playing) return;
    let raf = 0;
    const tick = () => { if (video.current) setT(video.current.currentTime); raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  const toggle = async () => {
    const v = video.current;
    if (!v) return;
    await audio().resume();
    if (v.paused) {
      if (v.ended || v.currentTime >= (v.duration || dur) - 0.05) v.currentTime = 0;
      await v.play();
    } else v.pause();
  };
  const seek = (to: number) => {
    const v = video.current;
    if (!v) return;
    v.currentTime = Math.max(0, Math.min(v.duration || dur, to));
    setT(v.currentTime);
  };

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === " ") { e.preventDefault(); void toggle(); }
      else if (e.key === "ArrowLeft") { e.preventDefault(); seek((video.current?.currentTime ?? 0) - (e.shiftKey ? 1 : 1 / 24)); }
      else if (e.key === "ArrowRight") { e.preventDefault(); seek((video.current?.currentTime ?? 0) + (e.shiftKey ? 1 : 1 / 24)); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const songLen = buf ? buf.duration : yt ? ytLen || 3600 : 0;
  const span = buf || yt ? musicSpan(s, dur, songLen) : null;
  const set = (patch: Partial<MusicSettings>) => setS((x) => ({ ...x, ...patch }));
  const songTimeAtPlayhead = s.songAt0 + t;

  return (
    <Card className="flex flex-col gap-4 p-3 sm:p-4">
      <div className="grid gap-4 md:grid-cols-[minmax(0,240px)_minmax(0,1fr)]">
        <div className="relative mx-auto aspect-[9/16] w-full max-w-60 overflow-hidden rounded-lg bg-black [container-type:inline-size]">
          {videoUrl ? (
            <video
              ref={video}
              src={videoUrl}
              playsInline
              onClick={() => void toggle()}
              onLoadedMetadata={(e) => setDur(e.currentTarget.duration)}
              onPlay={() => { setPlaying(true); restart(); }}
              onPause={(e) => { setPlaying(false); setT(e.currentTarget.currentTime); stop.current(); }}
              onSeeked={(e) => { setT(e.currentTarget.currentTime); restart(); }}
              onEnded={() => stop.current()}
              className="size-full object-contain"
            />
          ) : (
            <div className="absolute inset-0 grid place-items-center text-sm text-white/80"><span className="flex items-center gap-2"><Loader2 className="size-4 animate-spin" /> {Math.round(vProgress * 100)}%</span></div>
          )}
          {videoUrl ? <LyricOverlay lyrics={lyrics} t={t} /> : null}
        </div>

        <div className="flex min-w-0 flex-col gap-4">
          <div className="flex items-center gap-3">
            <button type="button" onClick={() => void toggle()} disabled={!videoUrl} aria-label={playing ? "Pause" : "Play"} className="grid size-11 shrink-0 place-items-center rounded-full bg-accent text-on-accent shadow-[0_0_14px_var(--accent-9)] disabled:opacity-50 [&_svg]:size-5">
              {playing ? <Pause /> : <Play />}
            </button>
            <div className="min-w-0">
              <div className="font-mono text-sm">{clock(t)} <span className="text-text-faint">/ {clock(dur)}</span></div>
              <div className="truncate text-xs text-text-muted">
                {track ? (songState ?? (yt && !ytReady ? `${track.name} · loading YouTube…` : span?.ok ? `${track.name} · song at ${clock(Math.max(0, songTimeAtPlayhead))}` : `${track.name} · not overlapping the video`)) : "No song picked. Choose one on the right."}
              </div>
            </div>
          </div>

          <Timeline dur={dur} t={t} s={s} set={set} song={buf ? { len: buf.duration, peaks: song!.peaks } : yt ? { len: songLen, peaks: null } : null} poster={clip.poster} onSeek={seek} />

          {track && span?.ok ? (
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-md bg-accent-subtle px-3 py-2 text-xs text-accent-text">
              <span>For TikTok / IG: start the song at <b className="font-mono">{clock(s.songAt0 + span.a)}</b></span>
              <span className="text-text-muted">· it comes in at {clock(span.a)} of the video{span.b < dur - 0.05 ? ` and stops at ${clock(span.b)}` : ""}</span>
            </div>
          ) : null}
          {yt ? (
            <div className="flex items-center gap-3 text-xs text-text-muted">
              <div ref={ytBox} className="aspect-video w-40 shrink-0 overflow-hidden rounded-md bg-black" />
              <span>Playing from YouTube for lining up only. Nothing is downloaded, so export without music and add this song in the app when you post. If you hear nothing on the first play, tap the YouTube box once.</span>
            </div>
          ) : null}

          {track ? (
            <div className="grid gap-3 text-sm sm:grid-cols-2">
              <Field label="Slide song" hint="drag it, or nudge">
                <div className="flex flex-wrap gap-1">
                  {[-1, -0.1, 0.1, 1].map((d) => (
                    <Button key={d} size="sm" onClick={() => set({ songAt0: Math.round((s.songAt0 - d) * 100) / 100 })}>{d > 0 ? "+" : "−"}{Math.abs(d)}s</Button>
                  ))}
                </div>
              </Field>
              <Field label="Music plays" hint={`${clock(span?.a ?? s.musicIn)} to ${clock(span?.b ?? s.musicOut ?? dur)}`}>
                <div className="flex flex-wrap gap-1">
                  <Button size="sm" onClick={() => set({ musicIn: Math.min(t, (s.musicOut ?? dur) - 0.1) })}>Start here</Button>
                  <Button size="sm" onClick={() => set({ musicOut: Math.max(t, s.musicIn + 0.1) })}>Stop here</Button>
                  {s.musicIn > 0 || s.musicOut != null ? <Button size="sm" variant="ghost" onClick={() => set({ musicIn: 0, musicOut: null })}>Whole video</Button> : null}
                </div>
              </Field>
              <Slider label="Volume" value={s.volume} min={0} max={1.5} step={0.05} show={`${Math.round(s.volume * 100)}%`} onChange={(v) => set({ volume: v })} />
              <div className="grid grid-cols-2 gap-3">
                <Slider label="Fade in" value={s.fadeIn} min={0} max={5} step={0.1} show={`${s.fadeIn.toFixed(1)}s`} onChange={(v) => set({ fadeIn: v })} />
                <Slider label="Fade out" value={s.fadeOut} min={0} max={5} step={0.1} show={`${s.fadeOut.toFixed(1)}s`} onChange={(v) => set({ fadeOut: v })} />
              </div>
              <p className="text-xs text-text-faint sm:col-span-2">
                Tip: to line up the hook, play the video, pause where the moment hits, then slide the song until the hook sits on the playhead. Space plays, arrows step.
              </p>
            </div>
          ) : null}
        </div>
      </div>
    </Card>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between gap-2"><span className="text-xs font-medium text-text-muted">{label}</span>{hint ? <span className="truncate font-mono text-[11px] text-text-faint">{hint}</span> : null}</div>
      {children}
    </div>
  );
}

function Slider({ label, value, min, max, step, show, onChange }: { label: string; value: number; min: number; max: number; step: number; show: string; onChange: (v: number) => void }) {
  return (
    <Field label={label} hint={show}>
      <input type="range" aria-label={label} min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="h-2 w-full cursor-pointer accent-[var(--accent-9)]" />
    </Field>
  );
}

/**
 * Two lanes: the video, and the song under it. Drag the song to slide it,
 * drag the edge handles to choose where music starts and stops, click to seek.
 */
function Timeline({ dur, t, s, set, song, poster, onSeek }: { dur: number; t: number; s: MusicSettings; set: (p: Partial<MusicSettings>) => void; song: { len: number; peaks: Float32Array | null } | null; poster: string | null; onSeek: (t: number) => void }) {
  const box = React.useRef<HTMLDivElement>(null);
  const canvas = React.useRef<HTMLCanvasElement>(null);
  const [w, setW] = React.useState(600);
  React.useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const len = Math.max(dur, 0.1);
  const pps = w / len;
  const x = (vt: number) => vt * pps;
  const span = song ? musicSpan(s, len, song.len) : null;

  // Draw the waveform where the song sits.
  React.useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const dpr = window.devicePixelRatio || 1;
    const H = 56;
    c.width = Math.round(w * dpr);
    c.height = H * dpr;
    const g = c.getContext("2d")!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, H);
    if (!song || !span) return;
    const css = getComputedStyle(c);
    const on = css.getPropertyValue("--accent-9").trim() || "#6366f1";
    const off = css.getPropertyValue("--neutral-8").trim() || "#999";
    const n = song.peaks?.length ?? 1;
    const secPer = song.len / n;
    for (let px = 0; px < w; px++) {
      const vt = px / pps;
      const st = s.songAt0 + vt;
      if (st < 0 || st >= song.len) continue;
      // No waveform for YouTube songs: a steady band with a tick every second of the song.
      const p = song.peaks ? song.peaks[Math.min(n - 1, Math.floor(st / secPer))] : (Math.floor(st) !== Math.floor(st + 1 / pps) ? 0.25 : 0.55);
      const inside = vt >= span.a && vt <= span.b;
      let level = 1;
      if (inside && span.fadeIn > 0 && vt < span.a + span.fadeIn) level = (vt - span.a) / span.fadeIn;
      if (inside && span.fadeOut > 0 && vt > span.b - span.fadeOut) level = Math.min(level, (span.b - vt) / span.fadeOut);
      const h = Math.max(1, p * (H - 6) * (inside ? 0.35 + 0.65 * level : 1));
      g.fillStyle = inside ? on : off;
      g.globalAlpha = inside ? 0.9 : 0.35;
      g.fillRect(px, (H - h) / 2, 1, h);
    }
  }, [w, pps, song, s, span?.a, span?.b, span?.fadeIn, span?.fadeOut]); // eslint-disable-line react-hooks/exhaustive-deps

  // Pointer drags: slide the song, or move a music edge.
  const drag = (kind: "slide" | "in" | "out") => (e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const start = { ...s };
    const move = (m: PointerEvent) => {
      const d = (m.clientX - startX) / pps;
      if (kind === "slide") set({ songAt0: Math.round((start.songAt0 - d) * 100) / 100 });
      else if (kind === "in") set({ musicIn: Math.max(0, Math.min((start.musicOut ?? len) - 0.1, start.musicIn + d)) });
      else set({ musicOut: Math.min(len, Math.max(start.musicIn + 0.1, (start.musicOut ?? len) + d)) });
    };
    const up = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };
  const seekAt = (e: React.PointerEvent) => {
    const r = box.current!.getBoundingClientRect();
    onSeek((e.clientX - r.left) / pps);
  };

  const ticks = [];
  const every = len > 40 ? 5 : len > 12 ? 2 : 1;
  for (let i = 0; i <= len; i += every) ticks.push(i);
  const musicOut = s.musicOut ?? len;

  return (
    <div className="flex flex-col gap-1 select-none">
      <div ref={box} className="relative" onPointerDown={seekAt}>
        <div className="relative h-5 cursor-pointer">
          {ticks.map((i) => (
            <span key={i} className="absolute top-0 -translate-x-1/2 font-mono text-[10px] text-text-faint" style={{ left: x(i) }}>{i}s</span>
          ))}
        </div>
        <div className="relative h-14 cursor-pointer overflow-hidden rounded-md border border-border bg-black/80" style={poster ? { backgroundImage: `url(${poster})`, backgroundSize: "auto 100%", backgroundRepeat: "repeat-x" } : undefined}>
          <span className="absolute left-1.5 top-1 rounded-sm bg-black/60 px-1 text-[10px] text-white">Video</span>
        </div>
        <div className="relative mt-1 h-14 overflow-hidden rounded-md border border-border bg-control">
          {song ? (
            <>
              <canvas ref={canvas} className="absolute inset-0 h-14 w-full cursor-grab active:cursor-grabbing" onPointerDown={drag("slide")} />
              <Handle left={x(s.musicIn)} label="Music starts" onPointerDown={drag("in")} />
              <Handle left={x(musicOut)} label="Music stops" onPointerDown={drag("out")} />
              {s.musicIn > 0 ? <div className="pointer-events-none absolute inset-y-0 left-0 bg-black/25" style={{ width: x(s.musicIn) }} /> : null}
              {musicOut < len ? <div className="pointer-events-none absolute inset-y-0 right-0 bg-black/25" style={{ width: w - x(musicOut) }} /> : null}
            </>
          ) : (
            <div className="grid h-full place-items-center text-xs text-text-faint"><canvas ref={canvas} className="hidden" />Pick or drop a song to see it here</div>
          )}
        </div>
        <div className="pointer-events-none absolute bottom-0 top-5 w-0.5 -translate-x-1/2 bg-danger" style={{ left: x(Math.min(t, len)) }} />
      </div>
    </div>
  );
}

function Handle({ left, label, onPointerDown }: { left: number; label: string; onPointerDown: (e: React.PointerEvent) => void }) {
  return (
    <button type="button" aria-label={label} title={label} onPointerDown={onPointerDown} className="absolute inset-y-0 z-10 w-3 -translate-x-1/2 cursor-ew-resize touch-none" style={{ left }}>
      <span className="mx-auto block h-full w-1 rounded-full bg-text" />
    </button>
  );
}

// ------------------------------------------------------------------ export

function ExportCard({ clip, track, exports, onQueued, timedLyrics: lyricCount }: { clip: Clip; track: Track | null; exports: Export[]; onQueued: (x: Export[]) => void; timedLyrics: number }) {
  const toast = useToast();
  const [busy, setBusy] = React.useState<boolean | null>(null);
  const [withLyrics, setWithLyrics] = React.useState(true);
  const go = async (withMusic: boolean) => {
    setBusy(withMusic);
    try {
      const r = await requestExport(clip.id, withMusic, withLyrics && lyricCount > 0);
      if (r.error || !r.exports) throw new Error(r.error ?? "Couldn't start the export");
      onQueued(r.exports);
      toast.success("Sent to your Mac to render");
    } catch (e) {
      toast.error((e as Error).message);
    }
    setBusy(null);
  };
  const STATUS: Record<Export["status"], [string, "accent" | "warning" | "success" | "danger"]> = { queued: ["Waiting for your Mac", "warning"], running: ["Rendering", "accent"], done: ["Done", "success"], error: ["Failed", "danger"] };
  return (
    <Card className="flex flex-col gap-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-medium">Export</h2>
          <p className="text-xs text-text-muted">Your Mac renders it at full quality and saves it in the job&apos;s exports folder.</p>
          {lyricCount ? (
            <label className="mt-1.5 flex items-center gap-2 text-xs">
              <input type="checkbox" checked={withLyrics} onChange={(e) => setWithLyrics(e.target.checked)} className="accent-[var(--accent-9)]" />
              Put the lyrics on the video ({lyricCount} timed {lyricCount === 1 ? "line" : "lines"})
            </label>
          ) : null}
        </div>
        <div className="flex gap-2">
          <Button variant="primary" onClick={() => go(true)} disabled={!track || !!track.youtubeId} title={track?.youtubeId ? "YouTube songs are only for lining up" : undefined} loading={busy === true}><Music className="size-3.5" /> With music</Button>
          <Button onClick={() => go(false)} loading={busy === false}>Without music</Button>
        </div>
      </div>
      {exports.length ? (
        <ul className="flex flex-col divide-y divide-border text-sm">
          {exports.map((e) => (
            <li key={e.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
              <Badge tone={STATUS[e.status][1]}>{STATUS[e.status][0]}</Badge>
              <span className="text-text-muted">{e.withMusic ? "With music" : "Without music"}{e.withLyrics ? " · lyrics" : ""} · {timeAgo(e.createdAt)}</span>
              {e.status === "running" || e.status === "queued" ? <Loader2 className="size-3.5 animate-spin text-text-faint" /> : null}
              {e.status === "error" ? <span className="w-full text-xs text-danger">{e.error}</span> : null}
              {e.status === "done" && e.result ? (
                <span className="ml-auto flex gap-3 text-xs">
                  <Link href={`/clips?c=${encodeURIComponent(e.result)}`} className="text-accent-text hover:underline">Watch</Link>
                  <a href={`/api/media?p=${encodeURIComponent(`studio/${e.result}`)}&dl=1`} className="flex items-center gap-1 text-accent-text hover:underline"><Download className="size-3" /> Download</a>
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </Card>
  );
}
