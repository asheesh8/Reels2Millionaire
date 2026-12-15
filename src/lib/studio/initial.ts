import type { StudioState } from "./types";

/**
 * The studio starts empty. Channels, videos and pipeline jobs show up here
 * once real accounts are connected and the Mac starts sending videos.
 */
export function emptyState(): StudioState {
  return { channels: [], videos: [], jobs: [], widgets: ["waiting", "kpis", "momentum", "sources", "tonight", "upnext"] };
}
