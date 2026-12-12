import { cn } from "@/lib/utils";

/**
 * Empty-state drawings. Ink line at 1.5px, one amber detail. Hand-coded so
 * strokes stay even and the ink follows light and dark.
 */
const ART = {
  folder: (
    <>
      <path d="M12 30a4 4 0 0 1 4-4h18l6 7h40a4 4 0 0 1 4 4v33a4 4 0 0 1-4 4H16a4 4 0 0 1-4-4V30Z" />
      <path d="M12 42h72" />
      <circle cx="66" cy="58" r="3.5" className="fill-accent stroke-accent" />
    </>
  ),
  drafting: (
    <>
      <path d="M20 30h56l8 20H12l8-20Z" />
      <path d="M22 50v28M74 50v28M30 78h-8M74 78h-8" />
      <path d="M40 40l16-6" />
      <circle cx="56" cy="34" r="3.5" className="fill-accent stroke-accent" />
    </>
  ),
  invoice: (
    <>
      <path d="M26 14h44v68l-7-5-7 5-8-5-8 5-7-5-7 5V14Z" />
      <path d="M36 30h24M36 42h24M36 54h14" />
      <circle cx="60" cy="54" r="3.5" className="fill-accent stroke-accent" />
    </>
  ),
  messages: (
    <>
      <path d="M16 22h44a4 4 0 0 1 4 4v22a4 4 0 0 1-4 4H34l-10 9v-9h-8a4 4 0 0 1-4-4V26a4 4 0 0 1 4-4Z" />
      <path d="M72 38h8a4 4 0 0 1 4 4v22a4 4 0 0 1-4 4h-8v9l-10-9H44" />
      <circle cx="26" cy="37" r="3.5" className="fill-accent stroke-accent" />
    </>
  ),
  calendar: (
    <>
      <rect x="14" y="20" width="68" height="62" rx="5" />
      <path d="M14 36h68M32 14v12M64 14v12" />
      <circle cx="58" cy="58" r="3.5" className="fill-accent stroke-accent" />
      <path d="M28 52h8M44 52h8M28 66h8M44 66h8" />
    </>
  ),
  key: (
    <>
      <circle cx="34" cy="48" r="16" />
      <path d="M50 48h32M72 48v10M82 48v7" />
      <circle cx="34" cy="48" r="3.5" className="fill-accent stroke-accent" />
    </>
  ),
} as const;

export type EmptyArtName = keyof typeof ART;

export function EmptyArt({ name, className }: { name: EmptyArtName; className?: string }) {
  return (
    <svg viewBox="0 0 96 96" fill="none" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden className={cn("size-24 stroke-text-muted", className)}>
      {ART[name]}
    </svg>
  );
}
