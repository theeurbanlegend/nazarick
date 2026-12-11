import { Plus } from "lucide-react";
import { ChainStatusBadge } from "@/components/ui/chain-status-badge";
import { ProgressBar } from "@/components/ui/progress-bar";

interface PreviewEarnCardProps {
  customer: string;
  initials: string;
  awarded: number;
  before: number;
  after: number;
  target: number;
  reward: string;
}

export function PreviewEarnCard({
  customer,
  initials,
  awarded,
  before,
  after,
  target,
  reward,
}: PreviewEarnCardProps) {
  return (
    <div className="w-64 rounded-xl border border-line bg-surface p-4 shadow-pop">
      <div className="flex items-center gap-3">
        <span className="flex size-9 items-center justify-center rounded-full bg-teal-50 text-xs font-semibold text-teal-700">
          {initials}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-ink">{customer}</p>
          <p className="text-[11px] text-muted">Visit recorded · just now</p>
        </div>
        <span className="inline-flex items-center gap-0.5 rounded-full bg-lime-300 px-2 py-0.5 text-xs font-semibold text-forest-900">
          <Plus className="size-3" strokeWidth={3} aria-hidden="true" />
          {awarded}
        </span>
      </div>
      <div className="mt-4 flex items-baseline justify-between">
        <p className="text-2xl font-semibold tracking-tight text-ink">
          {after}
          <span className="ml-1 text-xs font-medium text-muted">/ {target} pts</span>
        </p>
        <p className="text-[11px] font-medium text-teal-700">{target - after} to a {reward}</p>
      </div>
      <ProgressBar
        className="mt-2"
        value={after}
        previous={before}
        max={target}
        label={`${customer}'s progress to a ${reward}`}
        tone="teal"
      />
      <div className="mt-3">
        <ChainStatusBadge status="NOT_SUBMITTED" />
      </div>
    </div>
  );
}
