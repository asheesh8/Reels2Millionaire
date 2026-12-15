import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page";
import { Empty } from "@/components/ui/empty";
import { Mono } from "@/components/studio/bits";

const GOALS = [
  { label: "TikTok Creator Rewards", goal: "10K followers + 100K views in 30 days" },
  { label: "YouTube Partner Program", goal: "1K subs + 4K watch hours (long-form)" },
  { label: "Facebook Reels payout", goal: "Meta invites eligible Pages" },
];

export default function Analytics() {
  return (
    <>
      <PageHeader title="Analytics" description="Which videos held people, on which platform, and how close each channel is to getting paid." />
      <div className="grid gap-3 md:grid-cols-3">
        {GOALS.map((g) => (
          <Card key={g.label} className="flex flex-col gap-2 px-5 py-4">
            <Mono>{g.label}</Mono>
            <div className="text-sm font-semibold">{g.goal}</div>
            <div className="h-2.5 overflow-hidden rounded-full bg-control" />
            <div className="text-sm text-text-muted">No data yet</div>
          </Card>
        ))}
      </div>
      <Card className="mt-3 px-5 py-4">
        <div className="mb-3 text-sm font-semibold">Views by platform</div>
        <Empty art="invoice" title="No numbers yet" body="Views, watch time and top videos show up here once your accounts are connected." />
      </Card>
    </>
  );
}
