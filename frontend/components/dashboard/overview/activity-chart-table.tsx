import type { DayActivity } from "@/lib/dashboard-metrics";
import { fullDate, formatNumber } from "@/lib/format";

export function ActivityChartTable({ week, className }: { week: DayActivity[]; className?: string }) {
  return (
    <div className={className}>
      <table className="w-full text-sm">
        <caption className="sr-only">Loyalty activity for the last seven days</caption>
        <thead>
          <tr className="border-b border-line text-left text-xs text-muted">
            <th scope="col" className="py-2 pr-3 font-medium">Day</th>
            <th scope="col" className="py-2 pr-3 text-right font-medium">Earned</th>
            <th scope="col" className="py-2 pr-3 text-right font-medium">Redeemed</th>
            <th scope="col" className="py-2 text-right font-medium">Visits</th>
          </tr>
        </thead>
        <tbody>
          {week.map((d) => (
            <tr key={d.date} className="border-b border-line last:border-0">
              <th scope="row" className="py-2 pr-3 text-left font-normal text-ink-soft">{fullDate(d.date)}</th>
              <td className="py-2 pr-3 text-right tabular-nums text-ink">{formatNumber(d.earned)}</td>
              <td className="py-2 pr-3 text-right tabular-nums text-ink">{formatNumber(d.redeemed)}</td>
              <td className="py-2 text-right tabular-nums text-ink">{d.visits}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
