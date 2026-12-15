"use client";
import * as React from "react";
import { arrayMove } from "@dnd-kit/sortable";
import { emptyState } from "./initial";
import type { StudioState, WidgetKey } from "./types";

/**
 * One client store for the whole studio. It starts empty and keeps your
 * changes (approvals, schedule moves, layout) in this browser.
 * Later this is swapped for the real backend without the screens changing.
 */
type Action =
  | { type: "load"; state: StudioState }
  | { type: "approve"; id: string }
  | { type: "redo"; id: string }
  | { type: "undo"; id: string }
  | { type: "place"; id: string; slot: string | null }
  | { type: "moveJob"; from: string; to: string }
  | { type: "moveWidget"; from: WidgetKey; to: WidgetKey }
  | { type: "resetLayout" };

// v1 held the old sample data; bumping the key drops it.
const KEY = "studio:v2";
const DEFAULT_WIDGETS = emptyState().widgets;

function reducer(s: StudioState, a: Action): StudioState {
  switch (a.type) {
    case "load":
      return a.state;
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

type Ctx = { state: StudioState; dispatch: React.Dispatch<Action> };
const StudioCtx = React.createContext<Ctx | null>(null);

export function StudioProvider({ children }: { children: React.ReactNode }) {
  const [state, dispatch] = React.useReducer(reducer, undefined, () => emptyState());
  const loaded = React.useRef(false);

  React.useEffect(() => {
    try {
      localStorage.removeItem("studio:v1");
      const raw = localStorage.getItem(KEY);
      if (raw) dispatch({ type: "load", state: JSON.parse(raw) as StudioState });
    } catch {
      /* a bad save just means we start empty */
    }
    loaded.current = true;
  }, []);

  React.useEffect(() => {
    if (loaded.current) localStorage.setItem(KEY, JSON.stringify(state));
  }, [state]);

  return <StudioCtx.Provider value={{ state, dispatch }}>{children}</StudioCtx.Provider>;
}

export function useStudio() {
  const c = React.useContext(StudioCtx);
  if (!c) throw new Error("useStudio outside StudioProvider");
  return c;
}

export function useChannel(id: string) {
  const { state } = useStudio();
  return state.channels.find((c) => c.id === id)!;
}
