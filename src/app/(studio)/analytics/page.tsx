"use client";
import * as React from "react";
import { format, subDays } from "date-fns";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page";
import { GlowArea } from "@/components/ui/charts";
import { Mono } from "@/components/studio/bits";
import { SAMPLE_GOALS, SAMPLE_TOP, SAMPLE_VIEWS } from "@/lib/studio/sample";

export default function Analytics() {
  const labels = SAMPLE_VIEWS.map((_, i) => format(subDays(new Date(), SAMPLE_VIEWS.length - 1 - i), "MMM d"));
  const tiktok = SAMPLE_VIEWS.map((v) => Math.round(v * 0.56));
  const yt = SAMPLE_VIEWS.map((v, i) => Math.round(v * 0.29 + (i % 5) * 80));
  const fb = SAMPLE_VIEWS.map((v) => Math.round(v * 0.1));
  return (
    <>
      <PageHeader eyebrow="Sample numbers" title="Analytics" description="Which videos held people, on which platform, and how close each channel is to getting paid." />
      <div className="grid gap-3 md:grid-cols-3">
        {SAMPLE_GOALS.map((g) => (
          <Card key={g.label} className="flex flex-col gap-2 px-5 py-4">
            <Mono>{g.label}</Mono>
            <div className="text-sm font-semibold">{g.goal}</div>
            <div className="h-2.5 overflow-hidden rounded-full bg-control">
              <div className="h-full origin-left rounded-full bg-accent shadow-[0_0_12px_var(--accent-9)]" style={{ width: `${g.value}%`, animation: "grow-x 1200ms var(--ease-out) both" }} />
            </div>
            <div className="text-sm text-text-muted">{g.note}</div>
          </Card>
        ))}
      </div>
      <Card className="mt-3 px-5 py-4">
        <div className="text-sm font-semibold">Views by platform</div>
        <div className="mb-2 text-xs text-text-muted">Last 30 days</div>
        <GlowArea
          series={[
            { name: "TikTok", color: "var(--accent-9)", values: tiktok },
            { name: "YouTube", color: "oklch(0.62 0.2 330)", values: yt },
            { name: "Facebook", color: "oklch(0.65 0.12 190)", values: fb },
          ]}
          labels={labels}
          height={240}
        />
      </Card>
      <Card className="mt-3 overflow-x-auto px-5 py-4">
        <div className="mb-2 text-sm font-semibold">Top videos this week</div>
        <table className="w-full min-w-[560px] text-sm">
          <thead>
            <tr className="text-left">
              {["Video", "Views", "Watched to end", "Best on"].map((h) => <th key={h} className="py-2 pr-3 font-mono text-[11px] font-normal uppercase tracking-[0.08em] text-text-muted">{h}</th>)}
            </tr>
          </thead>
          <tbody>
            {SAMPLE_TOP.map((v) => (
              <tr key={v.title} className="border-t border-border">
                <td className="py-2.5 pr-3">{v.title}</td>
                <td className="tnum py-2.5 pr-3 font-mono">{v.views}</td>
                <td className="tnum py-2.5 pr-3 font-mono">{v.retention}</td>
                <td className="py-2.5 pr-3">{v.best}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </>
  );
}
