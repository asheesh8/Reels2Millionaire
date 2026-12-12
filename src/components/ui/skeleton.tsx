import type * as React from "react";
import { cn } from "@/lib/utils";

export const Skeleton = ({ className, style }: { className?: string; style?: React.CSSProperties }) => <div className={cn("animate-pulse rounded-md bg-control", className)} style={style} aria-hidden />;

/** Shaped like a page: a title row, a stat strip and a list. Used by loading.tsx so navigation never shows a blank screen. */
export function PageSkeleton() {
  return (
    <div aria-busy aria-label="Loading" role="status" className="space-y-6">
      <div className="space-y-2"><Skeleton className="h-3 w-20" /><Skeleton className="h-8 w-64" /><Skeleton className="h-4 w-96 max-w-full" /></div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">{Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-24 rounded-xl" />)}</div>
      <div className="space-y-2">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-12" />)}</div>
    </div>
  );
}

/** Four KPI tiles, the shape of StatGrid. */
export function StatRowSkeleton({ n = 4 }: { n?: number }) {
  return <div aria-busy role="status" aria-label="Loading figures" className="grid grid-cols-2 gap-3 lg:grid-cols-4">{Array.from({ length: n }, (_, i) => <Skeleton key={i} className="h-24 rounded-xl" />)}</div>;
}

/** A panel with a title row and a few lines, the shape of a Card with a list in it. */
export function CardSkeleton({ rows = 4, className }: { rows?: number; className?: string }) {
  return (
    <div aria-busy role="status" aria-label="Loading" className={cn("glass rounded-lg px-5 py-4", className)}>
      <Skeleton className="mb-4 h-4 w-40" />
      <div className="space-y-2.5">{Array.from({ length: rows }, (_, i) => <Skeleton key={i} className="h-4" style={{ width: `${88 - (i % 3) * 14}%` }} />)}</div>
    </div>
  );
}

/** A table-shaped block: header line and N rows. */
export function TableSkeleton({ rows = 8 }: { rows?: number }) {
  return (
    <div aria-busy role="status" aria-label="Loading list" className="space-y-2">
      <Skeleton className="h-8" />
      {Array.from({ length: rows }, (_, i) => <Skeleton key={i} className="h-11" />)}
    </div>
  );
}
