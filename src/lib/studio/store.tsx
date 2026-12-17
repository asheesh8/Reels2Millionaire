"use client";
import * as React from "react";
import { arrayMove } from "@dnd-kit/sortable";
import { emptyState } from "./initial";
import { getStudio, saveJobOrder, saveVideos } from "./actions";
import { STUDIO_CHANNEL, type StudioState, type Video, type WidgetKey } from "./types";

/**
 * One client store for the whole studio. Channels, videos and jobs come from
 * your Neon database (the Mac fills it in); your decisions are saved back there.
 * Only the dashboard layout stays in this browser.
 */
type Action =
  | { type: "load"; state: Partial<StudioState> }
  | { type: "approve"; id: string }
  | { type: "redo"; id: string }
  | { type: "undo"; id: string }
  | { type: "place"; id: string; slot: string | null }
  | { type: "moveJob"; from: string; to: string }
  | { type: "moveWidget"; from: WidgetKey; to: WidgetKey }
  | { type: "resetLayout" };

const LAYOUT_KEY = "studio:layout";
const DEFAULT_WIDGETS = emptyState().widgets;

function reducer(s: StudioState, a: Action): StudioState {
  switch (a.type) {
    case "load":
      return { ...s, ...a.state };
    case "approve":
      return { ...s, videos: s.videos.map((v) => (v.id === a.id ? { ...v, status: "approved" } : v)) };
    case "redo":
      return { ...s, videos: s.videos.map((v) => (v.id === a.id ? { ...v, status: "redo", slot: null } : v)) };
    case "undo":
      return { ...s, videos: s.videos.map((v) => (v.id === a.id ? { ...v, status: "review", slot: null } : v)) };
    case "place": {
      const moving = s.videos.find((v) => v.id === a.id);
      if (!moving) return s;
      // A channel posts once a day: dropping on a taken day swaps the two videos.
      const taken = a.slot ? s.videos.find((v) => v.id !== a.id && v.channelId === moving.channelId && v.slot === a.slot) : undefined;
      return {
        ...s,
        videos: s.videos.map((v) => {
          if (v.id === a.id) return { ...v, slot: a.slot, status: v.status === "review" ? "approved" : v.status };
          if (taken && v.id === taken.id) return { ...v, slot: moving.slot };
          return v;
        }),
      };
    }
    case "moveJob": {
      const from = s.jobs.findIndex((j) => j.id === a.from);
      const to = s.jobs.findIndex((j) => j.id === a.to);
      return from < 0 || to < 0 ? s : { ...s, jobs: arrayMove(s.jobs, from, to) };
    }
    case "moveWidget": {
      const from = s.widgets.indexOf(a.from);
      const to = s.widgets.indexOf(a.to);
      return from < 0 || to < 0 ? s : { ...s, widgets: arrayMove(s.widgets, from, to) };
    }
    case "resetLayout":
      return { ...s, widgets: DEFAULT_WIDGETS };
  }
}

/** Tells the page (as a toast) when a decision couldn't be saved. */
export const SAVE_FAILED = "studio:save-failed";
const failed = () => window.dispatchEvent(new Event(SAVE_FAILED));

/** Videos changed here in the last few seconds: a refresh that raced the save must not undo the tap. */
const pending = new Map<string, { status: Video["status"]; slot: string | null; until: number }>();

/** Saves whatever a user action changed (video decisions, tonight's order). Returns false if the save failed. */
async function persist(before: StudioState, after: StudioState) {
  const changed = after.videos
    .filter((v) => {
      const b = before.videos.find((x) => x.id === v.id);
      return b && (b.status !== v.status || b.slot !== v.slot);
    })
    .map((v) => ({ id: v.id, status: v.status, slot: v.slot }));
  const jobs: Promise<unknown>[] = [];
  if (changed.length) {
    for (const c of changed) pending.set(c.id, { status: c.status, slot: c.slot, until: Date.now() + 20_000 });
    jobs.push(saveVideos(changed));
  }
  const order = after.jobs.map((j) => j.id);
  if (order.join() !== before.jobs.map((j) => j.id).join()) jobs.push(saveJobOrder(order));
  try {
    await Promise.all(jobs);
    return true;
  } catch {
    for (const c of changed) pending.delete(c.id);
    failed();
    return false;
  }
}

/** Keeps taps that are still being saved on top of what the database said. */
function withPending(d: Partial<StudioState>): Partial<StudioState> {
  if (!d.videos || !pending.size) return d;
  const now = Date.now();
  for (const [id, p] of pending) if (p.until < now) pending.delete(id);
  return { ...d, videos: d.videos.map((v) => (pending.has(v.id) ? { ...v, status: pending.get(v.id)!.status, slot: pending.get(v.id)!.slot } : v)) };
}

type Ctx = { state: StudioState; dispatch: (a: Action) => void; loaded: boolean };
const StudioCtx = React.createContext<Ctx | null>(null);

export function StudioProvider({ children }: { children: React.ReactNode }) {
  const [state, rawDispatch] = React.useReducer(reducer, undefined, () => emptyState());
  const [loaded, setLoaded] = React.useState(false);
  const ref = React.useRef(state);
  ref.current = state;

  const dispatch = React.useCallback((a: Action) => {
    if (a.type !== "load" && a.type !== "moveWidget" && a.type !== "resetLayout") {
      const before = ref.current;
      void persist(before, reducer(before, a)).then((ok) => {
        // Put the screen back to what is really saved.
        if (!ok) getStudio().then((d) => rawDispatch({ type: "load", state: d })).catch(() => {});
      });
    }
    rawDispatch(a);
  }, []);

  React.useEffect(() => {
    try {
      localStorage.removeItem("studio:v1");
      localStorage.removeItem("studio:v2");
      const raw = localStorage.getItem(LAYOUT_KEY);
      if (raw) {
        const widgets = (JSON.parse(raw) as WidgetKey[]).filter((w) => DEFAULT_WIDGETS.includes(w));
        if (widgets.length === DEFAULT_WIDGETS.length) rawDispatch({ type: "load", state: { widgets } });
      }
    } catch {
      /* default layout */
    }
    let stop = false;
    const pull = () =>
      getStudio()
        .then((d) => {
          if (!stop) rawDispatch({ type: "load", state: withPending(d) });
        })
        .catch(() => {})
        .finally(() => !stop && setLoaded(true));
    pull();
    const t = setInterval(() => document.visibilityState === "visible" && pull(), 15000);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, []);

  React.useEffect(() => {
    localStorage.setItem(LAYOUT_KEY, JSON.stringify(state.widgets));
  }, [state.widgets]);

  return <StudioCtx.Provider value={{ state, dispatch, loaded }}>{children}</StudioCtx.Provider>;
}

export function useStudio() {
  const c = React.useContext(StudioCtx);
  if (!c) throw new Error("useStudio outside StudioProvider");
  return c;
}

/** A video's or job's channel, or the plain "Studio" mark when it has none yet. */
export function useChannelOf() {
  const { state } = useStudio();
  return React.useCallback((id: string) => state.channels.find((c) => c.id === id) ?? STUDIO_CHANNEL, [state.channels]);
}

export function useChannel(id: string) {
  return useChannelOf()(id);
}
