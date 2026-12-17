export type Platform = "tiktok" | "youtube" | "instagram" | "facebook";

export const PLATFORMS: { key: Platform; label: string; short: string }[] = [
  { key: "tiktok", label: "TikTok", short: "TikTok" },
  { key: "youtube", label: "YouTube Shorts", short: "YouTube" },
  { key: "instagram", label: "Instagram Reels", short: "Reels" },
  { key: "facebook", label: "Facebook Reels", short: "Facebook" },
];

/** How far each account can post today. "drafts" and "private" are the platforms' own limits until their app audits pass. */
export type AccountState = "connected" | "drafts" | "private" | "off";

export type Channel = {
  id: string;
  name: string;
  sub: string;
  /** CSS colour for the channel's mark and its row in the schedule. */
  color: string;
  /** Daily posting time, Eastern. */
  time: string;
  accounts: Record<Platform, AccountState>;
};

export type VideoStatus = "review" | "approved" | "redo" | "posted" | "gone";

export type Video = {
  id: string;
  channelId: string;
  title: string;
  episode: string;
  /** m:ss */
  length: string;
  caption: string;
  /** Exactly five, always including #fyp. */
  hashtags: string[];
  platforms: Platform[];
  status: VideoStatus;
  /** ISO date (yyyy-mm-dd) of its posting day, or null while it sits in the tray. */
  slot: string | null;
  /** Two colours for the placeholder thumbnail until real frames exist. */
  tint: [string, string];
  readyAt: string;
  /** Where the finished file can be watched, once uploaded. */
  fileUrl?: string;
  /** A still of the finished video, once uploaded. */
  poster?: string;
  /** The finished video's clip id, for opening it in the Editor. */
  clipId?: string;
};

export type StageState = "done" | "running" | "waiting" | "flag";
export const STAGES = ["Script", "Fact check", "Art", "Animate", "Voice + music", "Render"] as const;

export type Job = {
  id: string;
  channelId: string;
  title: string;
  stages: StageState[];
  note?: string;
};

export type WidgetKey = "waiting" | "latest" | "tonight" | "upnext";

export type StudioState = {
  channels: Channel[];
  videos: Video[];
  jobs: Job[];
  widgets: WidgetKey[];
  /** The Mac worker's last check-in, if it has ever checked in. */
  worker?: { lastSeen: string | null; detail: string } | null;
};

export type AgentStatus = "working" | "idle" | "waiting" | "offline" | "error";

export type Agent = {
  id: string;
  name: string;
  role: string;
  status: AgentStatus;
  /** What it is doing right now, in plain words. */
  detail: string;
  lastSeen: string | null;
};

export type RoomMessage = {
  id: string;
  ts: string;
  from: string;
  to: string;
  body: string;
  /** "room" = from log.md on the Mac, "dashboard" = typed here, "cloud" = posted by a cloud agent or the quick-answer layer. */
  source: string;
  delivered: boolean;
  /** Tap-to-send follow-ups offered with this message. */
  options: { label: string; value: string }[];
  replyTo: string | null;
  /** The option Ashish tapped, if any. */
  chosen: string | null;
};

/** Fallback for videos and jobs that don't belong to a channel yet. */
export const STUDIO_CHANNEL: Channel = {
  id: "studio",
  name: "Studio",
  sub: "No channel yet",
  color: "oklch(0.6 0.16 275)",
  time: "",
  accounts: { tiktok: "off", youtube: "off", instagram: "off", facebook: "off" },
};

export type Clip = {
  id: string;
  jobId: string;
  shot: string | null;
  /** "clip" = one shot, "video" = the finished cut. */
  kind: "clip" | "video";
  /** Who made it: mac, kaggle, hybrid (final composite), codex, edit. */
  source: string;
  label: string;
  /** Plays through /api/media (private, signed-in only). */
  src: string;
  /** A still of the first frame, for the grid. */
  poster: string | null;
  width: number | null;
  height: number | null;
  size: number;
  duration: number | null;
  fps: number | null;
  renderedAt: string;
};

/** A song in the private music library (for previews and exports). */
/** youtubeId set = a linked YouTube song: plays through YouTube's own player for lining up only, never downloaded or exported. */
export type Track = { id: string; name: string; src: string; size: number; duration: number | null; createdAt: string; youtubeId: string | null };

/**
 * How the song sits under the video. All times in seconds.
 * songAt0: the song time playing at video time 0 (negative = the song starts later).
 * musicIn / musicOut: the stretch of the video where music plays.
 */
export type MusicSettings = { songAt0: number; musicIn: number; musicOut: number | null; volume: number; fadeIn: number; fadeOut: number };
export const DEFAULT_MUSIC: MusicSettings = { songAt0: 0, musicIn: 0, musicOut: null, volume: 0.8, fadeIn: 0.5, fadeOut: 1.5 };

/** One on-screen lyric: the original line on top, the English below. Times are seconds of the video. */
export type LyricLine = { id: string; top: string; bottom: string; start: number | null; end: number | null };
/** "high" sits in the calm top third, "low" just above the app buttons. */
export type Lyrics = { pos: "high" | "low"; lines: LyricLine[]; /** glow colour from the reel palette, default warm sunset */ tint?: [number, number, number] };
export const EMPTY_LYRICS: Lyrics = { pos: "high", lines: [] };
/** Timed lines in order, each ending at its own end, else when the next starts (at most 8 s, 4 s for the last). */
export function timedLyrics(lines: LyricLine[]) {
  return lines
    .filter((l) => l.start != null)
    .sort((a, b) => a.start! - b.start!)
    .map((l, i, all) => ({ ...l, start: l.start!, end: l.end != null && l.end > l.start! ? l.end : Math.min(all[i + 1]?.start ?? l.start! + 4, l.start! + 8) }));
}

export type Edit = { clipId: string; trackId: string | null; settings: MusicSettings; lyrics: Lyrics };
export type Export = { id: string; clipId: string; withMusic: boolean; withLyrics: boolean; trackId: string | null; status: "queued" | "running" | "done" | "error"; result: string | null; error: string | null; createdAt: string };
