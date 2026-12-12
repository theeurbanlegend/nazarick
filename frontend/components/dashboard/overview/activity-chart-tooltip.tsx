import type { DayActivity } from "@/lib/dashboard-metrics";
import { fullDate, formatNumber } from "@/lib/format";

export function ActivityChartTooltip({ day }: { day: DayActivity }) {
  return (
    <div className="pointer-events-none w-48 rounded-lg border border-line bg-surface p-3 text-left shadow-pop">
      <p className="text-xs font-semibold text-ink">{fullDate(day.date)}</p>
      <dl className="mt-2 space-y-1.5 text-xs">
        <div className="flex items-center justify-between gap-3">
          <dt className="flex items-center gap-1.5 text-muted">
            <span className="size-2 rounded-[2px] bg-chart-earned" aria-hidden="true" />
            Earned
          </dt>
          <dd className="font-semibold text-ink tabular-nums">{formatNumber(day.earned)} pts</dd>
        </div>
        <div className="flex items-center justify-between gap-3">
          <dt className="flex items-center gap-1.5 text-muted">
            <span className="size-2 rounded-[2px] bg-chart-redeemed" aria-hidden="true" />
            Redeemed
          </dt>
          <dd className="font-semibold text-ink tabular-nums">{formatNumber(day.redeemed)} pts</dd>
        </div>
        <div className="flex items-center justify-between gap-3 border-t border-line pt-1.5 text-muted">
          <dt>Visits · rewards</dt>
          <dd className="tabular-nums text-ink-soft">
            {day.visits} · {day.redemptions}
          </dd>
        </div>
      </dl>
    </div>
  );
}
