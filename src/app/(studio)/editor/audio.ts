import type { MusicSettings } from "@/lib/studio/types";

/** Where the music actually plays on the video timeline (same maths the Mac uses to export). */
export function musicSpan(s: MusicSettings, videoLen: number, songLen: number) {
  const a = Math.max(s.musicIn, -s.songAt0, 0);
  const b = Math.min(s.musicOut ?? videoLen, videoLen, songLen - s.songAt0);
  const span = Math.max(0, b - a);
  return { a, b, ok: span >= 0.05, fadeIn: Math.min(s.fadeIn, span / 2), fadeOut: Math.min(s.fadeOut, span / 2) };
}

/** Song loudness, one value per bucket, for drawing the waveform. */
export function peaks(buf: AudioBuffer, buckets = 1600) {
  const ch = Array.from({ length: buf.numberOfChannels }, (_, i) => buf.getChannelData(i));
  const per = Math.max(1, Math.floor(buf.length / buckets));
  const out = new Float32Array(buckets);
  for (let i = 0; i < buckets; i++) {
    let max = 0;
    const start = i * per;
    for (let j = start; j < Math.min(start + per, buf.length); j += 8) {
      for (const c of ch) {
        const v = Math.abs(c[j]);
        if (v > max) max = v;
      }
    }
    out[i] = max;
  }
  // Scale so the loudest part fills the lane.
  let top = 0;
  for (const v of out) if (v > top) top = v;
  if (top > 0) for (let i = 0; i < buckets; i++) out[i] /= top;
  return out;
}

/**
 * Plays the song in step with the video from video time `t`.
 * Returns a stop function.
 */
export function playMusic(ctx: AudioContext, buf: AudioBuffer, s: MusicSettings, videoLen: number, t: number): () => void {
  const { a, b, ok, fadeIn, fadeOut } = musicSpan(s, videoLen, buf.duration);
  if (!ok || t >= b) return () => {};
  const from = Math.max(t, a);
  const now = ctx.currentTime + 0.03;
  const when = now + (from - t);
  const gain = ctx.createGain();
  const vol = s.volume;
  // The loudness at any point of the video.
  const level = (vt: number) => {
    let g = vol;
    if (fadeIn > 0 && vt < a + fadeIn) g *= Math.max(0, (vt - a) / fadeIn);
    if (fadeOut > 0 && vt > b - fadeOut) g *= Math.max(0, (b - vt) / fadeOut);
    return g;
  };
  const at = (vt: number) => when + (vt - from);
  gain.gain.setValueAtTime(level(from), when);
  if (fadeIn > 0 && from < a + fadeIn) gain.gain.linearRampToValueAtTime(level(a + fadeIn), at(a + fadeIn));
  if (fadeOut > 0) {
    const fo = Math.max(from, b - fadeOut);
    gain.gain.setValueAtTime(level(fo), at(fo));
    gain.gain.linearRampToValueAtTime(0, at(b));
  }
  gain.connect(ctx.destination);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.connect(gain);
  src.start(when, s.songAt0 + from, b - from);
  return () => {
    try {
      src.stop();
    } catch {}
    src.disconnect();
    gain.disconnect();
  };
}

export const clock = (s: number) => {
  const neg = s < 0;
  s = Math.abs(s);
  return `${neg ? "-" : ""}${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, "0")}`;
};
