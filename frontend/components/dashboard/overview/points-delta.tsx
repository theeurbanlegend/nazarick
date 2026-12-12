import { cn } from "@/lib/cn";
import { pointsLabel } from "./event-labels";

export function PointsDelta({ delta }: { delta: number }) {
  return (
    <span
      className={cn(
        "font-semibold tabular-nums",
        delta > 0 ? "text-success-700" : "text-ink-soft",
      )}
    >
      {pointsLabel(delta)}
      <span className="ml-0.5 text-xs font-normal text-muted">pts</span>
    </span>
  );
}
