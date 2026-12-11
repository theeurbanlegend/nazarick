import type { ComponentProps, ReactNode } from "react";
import { Check } from "lucide-react";
import { cn } from "@/lib/cn";

type CheckboxProps = Omit<ComponentProps<"input">, "type"> & { label: ReactNode };

export function Checkbox({ label, className, id, ...props }: CheckboxProps) {
  return (
    <label
      htmlFor={id}
      className={cn("group inline-flex cursor-pointer select-none items-center gap-2.5", className)}
    >
      <span className="relative inline-flex">
        <input
          id={id}
          type="checkbox"
          className="peer size-4.5 cursor-pointer appearance-none rounded-[5px] border border-line-strong bg-surface transition-colors checked:border-forest-800 checked:bg-forest-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
          {...props}
        />
        <Check
          className="pointer-events-none absolute inset-0 m-auto size-3 text-white opacity-0 transition-opacity peer-checked:opacity-100"
          strokeWidth={3}
          aria-hidden="true"
        />
      </span>
      <span className="text-sm text-ink-soft">{label}</span>
    </label>
  );
}
