import { Gift } from "lucide-react";

export function PreviewRedeemChip({ customer, reward }: { customer: string; reward: string }) {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-line bg-surface py-2.5 pl-2.5 pr-4 shadow-raised">
      <span className="flex size-8 items-center justify-center rounded-lg bg-lime-200 text-forest-800">
        <Gift className="size-4" aria-hidden="true" />
      </span>
      <div>
        <p className="text-xs font-semibold text-ink">Reward redeemed</p>
        <p className="text-[11px] text-muted">
          {customer} · {reward}
        </p>
      </div>
    </div>
  );
}
