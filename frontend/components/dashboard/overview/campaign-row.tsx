import type { Campaign } from "@/api/types";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { ProgressBar } from "@/components/ui/progress-bar";
import { formatNumber } from "@/lib/format";
import { CopyJoinCode } from "./copy-join-code";

const STATUS: Record<Campaign["status"], { label: string; tone: BadgeTone }> = {
  ACTIVE: { label: "Active", tone: "success" },
  PAUSED: { label: "Paused", tone: "warning" },
  DRAFT: { label: "Draft", tone: "neutral" },
};

interface CampaignRowProps {
  campaign: Campaign;
  pointsIssued: number;
  redemptions: number;
}

function ruleSummary(c: Campaign) {
  const earn =
    c.earningRule.type === "PER_VISIT"
      ? `${c.earningRule.value} pts per visit`
      : `1 pt per KSh ${formatNumber(c.earningRule.value)}`;
  return `${earn} · ${c.rewardDescription} at ${formatNumber(c.rewardThreshold)} pts`;
}

export function CampaignRow({ campaign, pointsIssued, redemptions }: CampaignRowProps) {
  const status = STATUS[campaign.status];
  const redeemedPoints = redemptions * campaign.rewardThreshold;
  const rate = pointsIssued ? Math.round((redeemedPoints / pointsIssued) * 100) : 0;
  return (
    <li className="space-y-4 p-5 sm:px-6">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate font-semibold text-ink">{campaign.name}</p>
          <p className="mt-0.5 text-[13px] text-muted">{ruleSummary(campaign)}</p>
        </div>
        <Badge tone={status.tone}>
          <span className="size-1.5 rounded-full bg-current" aria-hidden="true" />
          {status.label}
        </Badge>
      </div>
      <dl className="grid grid-cols-3 gap-3">
        <div>
          <dt className="text-xs text-muted">Members</dt>
          <dd className="mt-0.5 text-lg font-semibold tabular-nums text-ink">{formatNumber(campaign.memberCount)}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">Points issued</dt>
          <dd className="mt-0.5 text-lg font-semibold tabular-nums text-ink">{formatNumber(pointsIssued)}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">Rewards</dt>
          <dd className="mt-0.5 text-lg font-semibold tabular-nums text-ink">{formatNumber(redemptions)}</dd>
        </div>
      </dl>
      <div>
        <div className="mb-1.5 flex items-center justify-between text-xs">
          <span className="text-muted">Issued points redeemed</span>
          <span className="font-semibold tabular-nums text-ink-soft">{rate}%</span>
        </div>
        <ProgressBar value={rate} max={100} label={`${campaign.name}: ${rate}% of issued points redeemed`} tone="teal" size="sm" />
      </div>
      <CopyJoinCode code={campaign.joinCode} url={campaign.joinUrl} />
    </li>
  );
}
