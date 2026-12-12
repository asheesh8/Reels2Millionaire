"use client";
import * as React from "react";
import { Check, X } from "lucide-react";
import { cn } from "@/lib/utils";

type Toast = { id: number; text: string; tone: "success" | "error" };
type Api = { success: (text: string) => void; error: (text: string) => void };
const Ctx = React.createContext<Api>({ success: () => {}, error: () => {} });

/** App-style feedback: every save, import and failure says so, then gets out of the way. */
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = React.useState<Toast[]>([]);
  const seq = React.useRef(0);
  const push = React.useCallback((tone: Toast["tone"], text: string) => {
    const id = ++seq.current;
    setItems((s) => [...s.slice(-3), { id, text, tone }]);
    setTimeout(() => setItems((s) => s.filter((t) => t.id !== id)), tone === "error" ? 7000 : 3800);
  }, []);
  const api = React.useMemo<Api>(() => ({ success: (t) => push("success", t), error: (t) => push("error", t) }), [push]);
  return (
    <Ctx.Provider value={api}>
      {children}
      <div className="pointer-events-none fixed inset-x-3 bottom-24 z-[60] flex flex-col items-center gap-2 md:bottom-6 md:items-end md:right-6 md:left-auto" aria-live="polite" role="status">
        {items.map((t) => (
          <div key={t.id} className={cn("glass rise-in pointer-events-auto flex max-w-sm items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-sm", t.tone === "error" && "border-danger/50")}>
            {t.tone === "success" ? <Check className="size-4 shrink-0 text-success" aria-hidden /> : <X className="size-4 shrink-0 text-danger" aria-hidden />}
            <span className="min-w-0">{t.text}</span>
            <button type="button" aria-label="Dismiss" className="ml-1 text-text-faint hover:text-text" onClick={() => setItems((s) => s.filter((x) => x.id !== t.id))}><X className="size-3.5" /></button>
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}
export const useToast = () => React.useContext(Ctx);
