import { cn } from "@/lib/cn";

interface ProgressBarProps {
  value: number;
  max: number;
  label: string;
  /** Optional earlier value, drawn as a lighter segment (e.g. balance before a visit). */
  previous?: number;
  tone?: "brand" | "lime" | "teal";
  size?: "sm" | "md" | "lg";
  className?: string;
}

const FILL = {
  brand: "bg-forest-800",
  lime: "bg-lime-300",
  teal: "bg-teal-600",
} as const;

export function ProgressBar({
  value,
  max,
  label,
  previous,
  tone = "brand",
  size = "md",
  className,
}: ProgressBarProps) {
  const pct = (n: number) => Math.max(0, Math.min(100, (n / max) * 100));
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={Math.min(value, max)}
      className={cn(
        "relative w-full overflow-hidden rounded-full bg-forest-50",
        size === "sm" && "h-1.5",
        size === "md" && "h-2.5",
        size === "lg" && "h-3.5",
        className,
      )}
    >
      <div
        className={cn("absolute inset-y-0 left-0 rounded-full opacity-35", FILL[tone])}
        style={{ width: `${pct(value)}%` }}
      />
      <div
        className={cn(
          "absolute inset-y-0 left-0 rounded-full transition-[width] duration-700 ease-out",
          FILL[tone],
        )}
        style={{ width: `${pct(previous ?? value)}%` }}
      />
    </div>
  );
}
