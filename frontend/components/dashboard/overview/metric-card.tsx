import type { LucideIcon } from "lucide-react";
import { ArrowDownRight, ArrowRight, ArrowUpRight } from "lucide-react";
import { cn } from "@/lib/cn";

interface MetricCardProps {
  label: string;
  value: string;
  Icon: LucideIcon;
  /** Signed change; null hides the chip. */
  delta: number | null;
  deltaLabel: string | null;
  caption: string;
  /** Optional secondary figure beside the value, e.g. "64%". */
  aside?: string;
}

export function MetricCard({ label, value, Icon, delta, deltaLabel, caption, aside }: MetricCardProps) {
  const direction = delta === null ? null : delta > 0 ? "up" : delta < 0 ? "down" : "flat";
  const DeltaIcon = direction === "up" ? ArrowUpRight : direction === "down" ? ArrowDownRight : ArrowRight;
  return (
    <div className="flex flex-col rounded-xl border border-line bg-surface p-5 shadow-card">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-medium text-muted">{label}</p>
        <span className="flex size-9 items-center justify-center rounded-lg bg-forest-50 text-forest-700">
          <Icon className="size-[18px]" aria-hidden="true" />
        </span>
      </div>
      <p className="mt-3 flex items-baseline gap-2">
        <span className="text-[2rem] font-semibold leading-none tracking-[-0.03em] text-ink tabular-nums">{value}</span>
        {aside ? <span className="text-sm font-medium text-muted">{aside}</span> : null}
      </p>
      <p className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-muted">
        {direction && deltaLabel ? (
          <span
            className={cn(
              "inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-xs font-semibold tabular-nums",
              direction === "up" && "bg-success-50 text-success-700",
              direction === "down" && "bg-danger-50 text-danger-700",
              direction === "flat" && "bg-subtle text-ink-soft",
            )}
          >
            <DeltaIcon className="size-3.5" aria-hidden="true" />
            <span className="sr-only">{direction === "up" ? "Up" : direction === "down" ? "Down" : "No change"}</span>
            {deltaLabel}
          </span>
        ) : null}
        <span>{caption}</span>
      </p>
    </div>
  );
}
