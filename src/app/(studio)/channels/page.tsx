"use client";
import * as React from "react";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Empty } from "@/components/ui/empty";
import { ChannelMark } from "@/components/studio/bits";
import { useStudio } from "@/lib/studio/store";
import { PLATFORMS, type AccountState } from "@/lib/studio/types";

const STATE: Record<Exclude<AccountState, "off">, { tone: "success" | "warning"; label: string; why: string }> = {
  connected: { tone: "success", label: "Posts directly", why: "" },
  drafts: { tone: "warning", label: "Drafts only", why: "Lands in your TikTok inbox; you pick the sound and tap Post. Direct posting opens after TikTok audits the app." },
  private: { tone: "warning", label: "Private until audit", why: "Uploads go up Private and Studio schedules them in YouTube Studio until Google audits the app." },
};

export default function Channels() {
  const { state } = useStudio();
  return (
    <>
      <PageHeader title="Channels" description="Every brand on every platform. Connect once with the platform's own sign-in; posting uses the official APIs only." />
      {state.channels.length === 0 ? (
        <Card><Empty art="folder" title="No channels yet" body="Your channels and their TikTok, YouTube, Instagram and Facebook accounts will show up here." /></Card>
      ) : null}
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {state.channels.map((c) => (
          <Card key={c.id} className="flex flex-col gap-1 px-5 py-4">
            <div className="mb-2 flex items-center gap-3">
              <ChannelMark channel={c} size={34} />
              <div className="min-w-0">
                <div className="font-semibold">{c.name}</div>
                <div className="text-xs text-text-faint">{c.sub} · posts {c.time} ET</div>
              </div>
            </div>
            {PLATFORMS.map((p) => {
              const s = c.accounts[p.key];
              return (
                <div key={p.key} className="flex items-center gap-3 border-t border-border py-2.5 text-sm">
                  <span className="flex-1">{p.label}</span>
                  {s === "off" ? (
                    <Button variant="primary" size="sm">Connect</Button>
                  ) : (
                    <Badge tone={STATE[s].tone} title={STATE[s].why || undefined}>{STATE[s].label}</Badge>
                  )}
                </div>
              );
            })}
          </Card>
        ))}
      </div>
      <Card className="mt-3 px-5 py-4 text-sm leading-relaxed text-text-muted">
        <span className="font-semibold text-text">Platform limits today.</span> TikTok posts land as drafts until TikTok audits the app. YouTube uploads stay Private until Google's audit, so Studio schedules them for you. Instagram and Facebook Reels post directly from your own Page.
      </Card>
    </>
  );
}
