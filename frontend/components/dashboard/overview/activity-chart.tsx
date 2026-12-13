"use client";

import { useState } from "react";
import { ChartColumn, Table2 } from "lucide-react";
import { cn } from "@/lib/cn";
import type { DayActivity } from "@/lib/dashboard-metrics";
import { fullDate, formatNumber, weekdayShort } from "@/lib/format";
import { ActivityChartLegend } from "./activity-chart-legend";
import { ActivityChartTable } from "./activity-chart-table";
import { ActivityChartTooltip } from "./activity-chart-tooltip";
import { niceTicks } from "./chart-scale";

/**
 * Grouped bars: points earned vs redeemed per day (one shared y-axis).
 * Colours are the validated chart tokens; identity is also carried by the
 * legend, the tooltip labels and a table view.
 */
export function ActivityChart({ week }: { week: DayActivity[] }) {
  const [active, setActive] = useState<number | null>(null);
  const [view, setView] = useState<"chart" | "table">("chart");

  const ticks = niceTicks(Math.max(...week.map((d) => Math.max(d.earned, d.redeemed)), 0));
  const top = ticks.at(-1) || 1;
  const totals = week.reduce(
    (acc, d) => ({ earned: acc.earned + d.earned, redeemed: acc.redeemed + d.redeemed }),
    { earned: 0, redeemed: 0 },
  );
  const empty = totals.earned === 0 && totals.redeemed === 0;
  const pct = (v: number) => `${(v / top) * 100}%`;

  return (
    <section aria-labelledby="activity-heading" className="flex h-full flex-col rounded-xl border border-line bg-surface p-5 shadow-card sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="activity-heading" className="text-base font-semibold text-ink">
            Loyalty activity
          </h2>
          <p className="mt-0.5 text-[13px] text-muted">Points earned and redeemed, last 7 days</p>
        </div>
        <div className="flex rounded-lg border border-line bg-canvas p-0.5" role="group" aria-label="Chart view">
          {(
            [
              { key: "chart", label: "Chart", Icon: ChartColumn },
              { key: "table", label: "Table", Icon: Table2 },
            ] as const
          ).map(({ key, label, Icon }) => (
            <button
              key={key}
              type="button"
              onClick={() => setView(key)}
              aria-pressed={view === key}
              className={cn(
                "inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors",
                view === key ? "bg-surface text-ink shadow-card" : "text-muted hover:text-ink",
              )}
            >
              <Icon className="size-3.5" aria-hidden="true" />
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-4">
        <ActivityChartLegend earned={totals.earned} redeemed={totals.redeemed} />
      </div>

      {view === "table" ? (
        <ActivityChartTable week={week} className="mt-4" />
      ) : (
        <div className="mt-5 flex flex-1 gap-3">
          {/* y-axis */}
          <div className="relative h-52 w-8 shrink-0 text-right text-[11px] tabular-nums text-faint sm:h-60" aria-hidden="true">
            {ticks.map((t) => (
              <span key={t} className="absolute right-0 translate-y-1/2 leading-none" style={{ bottom: pct(t) }}>
                {formatNumber(t)}
              </span>
            ))}
          </div>

          <div className="relative min-w-0 flex-1">
            {/* plot */}
            <div className="relative h-52 sm:h-60">
              {ticks.map((t) => (
                <div
                  key={t}
                  aria-hidden="true"
                  className={cn("absolute inset-x-0 border-t", t === 0 ? "border-line-strong" : "border-dashed border-line")}
                  style={{ bottom: pct(t) }}
                />
              ))}
              {empty ? (
                <p className="absolute inset-0 flex items-center justify-center text-sm text-muted">
                  No points earned or redeemed in the last 7 days
                </p>
              ) : null}
              <ul className="absolute inset-0 flex" aria-label="Daily points">
                {week.map((d, i) => {
                  const align = i < 2 ? "left-0" : i > week.length - 3 ? "right-0" : "left-1/2 -translate-x-1/2";
                  return (
                    <li key={d.date} className="relative flex flex-1">
                      <button
                        type="button"
                        className={cn(
                          "flex w-full items-end justify-center gap-0.5 rounded-t-md outline-offset-0 transition-colors",
                          active === i && "bg-forest-50/70",
                        )}
                        onMouseEnter={() => setActive(i)}
                        onMouseLeave={() => setActive(null)}
                        onFocus={() => setActive(i)}
                        onBlur={() => setActive(null)}
                        aria-label={`${fullDate(d.date)}: ${d.earned} points earned, ${d.redeemed} points redeemed, ${d.visits} visits`}
                      >
                        <span
                          className="w-[38%] max-w-3.5 rounded-t-[4px] bg-chart-earned transition-[height] duration-500 ease-out"
                          style={{ height: d.earned ? `max(${pct(d.earned)}, 3px)` : 0 }}
                        />
                        <span
                          className="w-[38%] max-w-3.5 rounded-t-[4px] bg-chart-redeemed transition-[height] duration-500 ease-out"
                          style={{ height: d.redeemed ? `max(${pct(d.redeemed)}, 3px)` : 0 }}
                        />
                      </button>
                      {active === i ? (
                        <div
                          className={cn("absolute z-10", align)}
                          style={{ bottom: `calc(${pct(Math.max(d.earned, d.redeemed))} + 10px)` }}
                        >
                          <ActivityChartTooltip day={d} />
                        </div>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </div>
            {/* x-axis */}
            <div className="flex h-6 items-end" aria-hidden="true">
              {week.map((d, i) => (
                <span
                  key={d.date}
                  className={cn(
                    "flex-1 text-center text-[11px]",
                    i === week.length - 1 ? "font-semibold text-ink-soft" : "text-faint",
                  )}
                >
                  {i === week.length - 1 ? "Today" : weekdayShort(d.date)}
                </span>
              ))}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
