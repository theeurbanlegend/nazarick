import { Check } from "lucide-react";
import { cn } from "@/lib/cn";

interface StepperProps {
  steps: string[];
  /** Zero-based index of the active step. */
  current: number;
  className?: string;
  /** Accessible name of the progress list. */
  label?: string;
}

export function Stepper({ steps, current, className, label = "Sign-up progress" }: StepperProps) {
  return (
    <ol className={cn("flex items-center gap-2", className)} aria-label={label}>
      {steps.map((label, i) => {
        const done = i < current;
        const active = i === current;
        return (
          <li key={label} className="flex flex-1 items-center gap-2 last:flex-none">
            <span className="flex items-center gap-2" aria-current={active ? "step" : undefined}>
              <span
                className={cn(
                  "flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold transition-colors",
                  done && "bg-forest-800 text-lime-300",
                  active && "bg-lime-300 text-forest-900 ring-4 ring-lime-300/35",
                  !done && !active && "border border-line-strong bg-surface text-faint",
                )}
              >
                {done ? <Check className="size-3.5" strokeWidth={3} aria-hidden="true" /> : i + 1}
              </span>
              <span
                className={cn(
                  "whitespace-nowrap text-[13px] font-medium",
                  active ? "text-ink" : done ? "text-ink-soft" : "text-faint",
                  !active && "max-sm:sr-only",
                )}
              >
                {label}
                <span className="sr-only">{done ? " (completed)" : active ? " (current)" : ""}</span>
              </span>
            </span>
            {i < steps.length - 1 ? (
              <span
                className={cn("h-px flex-1 transition-colors", done ? "bg-forest-800" : "bg-line")}
                aria-hidden="true"
              />
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}
