import { formatNumber } from "@/lib/format";

interface LegendProps {
  earned: number;
  redeemed: number;
}

export function ActivityChartLegend({ earned, redeemed }: LegendProps) {
  return (
    <ul className="flex flex-wrap items-center gap-x-5 gap-y-1 text-[13px] text-muted">
      <li className="flex items-center gap-2">
        <span className="size-2.5 rounded-[3px] bg-chart-earned" aria-hidden="true" />
        Points earned
        <span className="font-semibold text-ink tabular-nums">{formatNumber(earned)}</span>
      </li>
      <li className="flex items-center gap-2">
        <span className="size-2.5 rounded-[3px] bg-chart-redeemed" aria-hidden="true" />
        Points redeemed
        <span className="font-semibold text-ink tabular-nums">{formatNumber(redeemed)}</span>
      </li>
    </ul>
  );
}
