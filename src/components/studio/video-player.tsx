"use client";
import * as React from "react";
import { Loader2, Play } from "lucide-react";
import { cn } from "@/lib/utils";

/** Plays a private video. Streams with seeking; if the browser won't stream it, loads the whole file once. */
export function VideoPlayer({ src, poster, className }: { src?: string; poster?: string; className?: string }) {
  const [on, setOn] = React.useState(false);
  const [url, setUrl] = React.useState<string | null>(null);
  const [state, setState] = React.useState<"idle" | "loading" | "error">("idle");
  const tried = React.useRef(false);
  React.useEffect(() => () => { if (url?.startsWith("blob:")) URL.revokeObjectURL(url); }, [url]);

  const fallback = async () => {
    if (!src || tried.current) return setState("error");
    tried.current = true;
    setState("loading");
    try {
      const r = await fetch(src);
      if (!r.ok) throw new Error();
      setUrl(URL.createObjectURL(new Blob([await r.blob()], { type: "video/mp4" })));
      setState("idle");
    } catch {
      setState("error");
    }
  };

  if (!src) {
    return (
      <div className={cn("grid aspect-[9/16] place-items-center rounded-lg bg-black/85 px-4 text-center text-xs text-white/70", className)}>
        <span><Loader2 className="mx-auto mb-2 size-5 animate-spin" />Uploading from your Mac…</span>
      </div>
    );
  }
  if (!on) {
    return (
      <button type="button" onClick={() => { setOn(true); setUrl(src); }} aria-label="Play" className={cn("group relative aspect-[9/16] overflow-hidden rounded-lg bg-black", className)}>
        {poster ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={poster} alt="" className="size-full object-cover opacity-90 transition-[opacity,transform] duration-500 group-hover:scale-[1.03] group-hover:opacity-100" />
        ) : null}
        <span className="absolute inset-0 grid place-items-center">
          <span className="grid size-16 place-items-center rounded-full bg-white/90 text-black shadow-[0_0_30px_rgba(255,255,255,.45)] backdrop-blur transition-transform duration-300 group-hover:scale-110"><Play className="ml-0.5 size-6 fill-current" /></span>
        </span>
      </button>
    );
  }
  return (
    <div className={cn("relative aspect-[9/16] overflow-hidden rounded-lg bg-black", className)}>
      {url ? (
        <video key={url} src={url} poster={poster} controls autoPlay playsInline preload="metadata" onError={() => void fallback()} className="size-full object-contain" />
      ) : null}
      {state !== "idle" ? (
        <div className="absolute inset-0 grid place-items-center bg-black/70 px-4 text-center text-xs text-white/80">
          {state === "loading" ? <span className="flex items-center gap-2"><Loader2 className="size-4 animate-spin" /> Loading…</span> : "Couldn't play this. Try signing in again."}
        </div>
      ) : null}
    </div>
  );
}

