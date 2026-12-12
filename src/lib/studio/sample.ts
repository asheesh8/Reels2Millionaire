import { addDays, format } from "date-fns";
import type { StudioState } from "./types";

/**
 * Sample data so every screen works before the real sources are wired.
 * Channel names are working names; numbers are placeholders.
 */
export function sampleState(today = new Date()): StudioState {
  const d = (n: number) => format(addDays(today, n), "yyyy-MM-dd");
  return {
    channels: [
      { id: "gary", name: "Gary Got This", sub: "Working name · comedy", color: "oklch(0.72 0.15 80)", time: "4:00 PM", accounts: { tiktok: "drafts", youtube: "private", instagram: "off", facebook: "off" } },
      { id: "close", name: "Close Call", sub: "Working name · true stories", color: "oklch(0.6 0.16 250)", time: "5:00 PM", accounts: { tiktok: "drafts", youtube: "private", instagram: "connected", facebook: "connected" } },
      { id: "lived", name: "Lived To Tell", sub: "@livedtotelltales · survival", color: "oklch(0.6 0.12 190)", time: "6:00 PM", accounts: { tiktok: "drafts", youtube: "private", instagram: "off", facebook: "connected" } },
    ],
    videos: [
      { id: "v1", channelId: "close", episode: "Ep 03", title: "The jump she almost didn't make", length: "1:08", caption: "She had 0.4 seconds to decide.", hashtags: ["#fyp", "#truestory", "#closecall", "#skiing", "#storytime"], platforms: ["tiktok", "youtube", "instagram", "facebook"], status: "review", slot: null, tint: ["oklch(0.55 0.14 250)", "oklch(0.35 0.12 280)"], readyAt: "3:10 AM" },
      { id: "v2", channelId: "gary", episode: "Ep 08", title: "Gary vs. the self-checkout", length: "1:12", caption: "Gary has never been wrong. Until now.", hashtags: ["#fyp", "#gary", "#comedy", "#animation", "#relatable"], platforms: ["tiktok", "youtube", "instagram"], status: "review", slot: null, tint: ["oklch(0.75 0.15 80)", "oklch(0.6 0.19 40)"], readyAt: "4:02 AM" },
      { id: "v3", channelId: "lived", episode: "Ep 07", title: "Trapped in the ice cave", length: "1:31", caption: "Day 3. The radio finally crackled.", hashtags: ["#fyp", "#truestory", "#survival", "#caves", "#storytime"], platforms: ["tiktok", "youtube", "facebook"], status: "review", slot: null, tint: ["oklch(0.62 0.1 200)", "oklch(0.35 0.08 240)"], readyAt: "5:20 AM" },
      { id: "v4", channelId: "gary", episode: "Ep 07", title: "Gary vs. the parking garage", length: "1:05", caption: "He knows a shortcut.", hashtags: ["#fyp", "#gary", "#comedy", "#animation", "#parking"], platforms: ["tiktok", "youtube"], status: "approved", slot: d(0), tint: ["oklch(0.78 0.13 90)", "oklch(0.62 0.17 50)"], readyAt: "Yesterday" },
      { id: "v5", channelId: "close", episode: "Ep 02", title: "The avalanche phone call", length: "1:14", caption: "He answered on the second ring.", hashtags: ["#fyp", "#truestory", "#closecall", "#avalanche", "#storytime"], platforms: ["tiktok", "youtube", "facebook"], status: "approved", slot: d(0), tint: ["oklch(0.7 0.06 240)", "oklch(0.4 0.1 260)"], readyAt: "Yesterday" },
      { id: "v6", channelId: "lived", episode: "Ep 06", title: "Lost on the salt flats", length: "1:22", caption: "The car died at mile 40.", hashtags: ["#fyp", "#truestory", "#survival", "#desert", "#storytime"], platforms: ["tiktok", "youtube", "facebook"], status: "approved", slot: d(1), tint: ["oklch(0.85 0.06 80)", "oklch(0.6 0.1 50)"], readyAt: "Yesterday" },
      { id: "v7", channelId: "gary", episode: "Ep 09", title: "Gary does his taxes", length: "1:09", caption: "Gary found a loophole.", hashtags: ["#fyp", "#gary", "#comedy", "#animation", "#taxes"], platforms: ["tiktok", "youtube", "instagram"], status: "approved", slot: null, tint: ["oklch(0.8 0.12 120)", "oklch(0.55 0.15 150)"], readyAt: "Today" },
    ],
    jobs: [
      { id: "j1", channelId: "gary", title: "Gary vs. the gym", stages: ["done", "done", "done", "done", "running", "waiting"] },
      { id: "j2", channelId: "close", title: "The bridge that held", stages: ["done", "flag", "waiting", "waiting", "waiting", "waiting"], note: "Date of the rescue doesn't match two sources" },
      { id: "j3", channelId: "lived", title: "Night on the glacier", stages: ["done", "done", "running", "waiting", "waiting", "waiting"] },
      { id: "j4", channelId: "gary", title: "Gary at the DMV", stages: ["running", "waiting", "waiting", "waiting", "waiting", "waiting"] },
    ],
    widgets: ["waiting", "kpis", "momentum", "sources", "tonight", "upnext"],
  };
}

export const SAMPLE_KPIS = [
  { label: "Views · 7 days", value: 412000, display: "412K", trend: 38, spark: [8, 9, 12, 11, 14, 18, 17, 22, 26, 31] },
  { label: "Followers", value: 9840, trend: 14, spark: [60, 62, 63, 66, 70, 73, 78, 84, 90, 98] },
  { label: "Est. payout · Dec", value: 41, display: "$41", trend: 78, spark: [2, 3, 3, 5, 6, 8, 9, 12, 14, 17] },
  { label: "Posting streak", value: 11, display: "11 days", trend: null, spark: [] },
];

export const SAMPLE_VIEWS = Array.from({ length: 30 }, (_, i) => Math.round(4000 + i * 420 + Math.sin(i / 2.4) * 1800 + (i % 4) * 600));

export const SAMPLE_SOURCES = [
  { label: "TikTok", value: 231 },
  { label: "YouTube", value: 118 },
  { label: "Facebook", value: 41 },
  { label: "Instagram", value: 22 },
];

export const SAMPLE_GOALS = [
  { label: "TikTok Creator Rewards", goal: "10K followers + 100K views in 30 days", value: 82, note: "Close Call: 8,200 of 10,000 followers. Views goal already met." },
  { label: "YouTube Partner Program", goal: "1K subs + 4K watch hours (long-form)", value: 34, note: "Weekly compilations count toward watch hours." },
  { label: "Facebook Reels payout", goal: "Eligible on 2 of 3 Pages", value: 66, note: "Lived To Tell and Close Call are earning." },
];

export const SAMPLE_TOP = [
  { title: "Close Call · The ski jump", views: "96,400", retention: "71%", best: "TikTok" },
  { title: "Gary vs. the parking garage", views: "61,200", retention: "64%", best: "YouTube" },
  { title: "Lived To Tell · Ep 06", views: "38,900", retention: "58%", best: "Facebook" },
  { title: "Gary vs. the group chat", views: "22,150", retention: "49%", best: "TikTok" },
];
