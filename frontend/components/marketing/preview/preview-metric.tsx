import { TrendingUp } from "lucide-react";

export function PreviewMetric({ label, value, change }: { label: string; value: string; change: string }) {
  return (
    <div className="rounded-lg border border-line bg-surface p-3">
      <p className="text-[11px] font-medium text-muted">{label}</p>
      <p className="mt-1 text-xl font-semibold tracking-tight text-ink">{value}</p>
      <p className="mt-1 inline-flex items-center gap-1 text-[10.5px] font-medium text-success-700">
        <TrendingUp className="size-3" aria-hidden="true" />
        {change}
      </p>
    </div>
  );
}
