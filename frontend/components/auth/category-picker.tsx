import type { BusinessCategory } from "@/api/types";
import { cn } from "@/lib/cn";
import { BUSINESS_CATEGORIES } from "@/lib/constants";
import { CATEGORY_ICONS } from "./category-icons";

interface CategoryPickerProps {
  name: string;
  value: BusinessCategory | "";
  onChange: (value: BusinessCategory) => void;
  invalid?: boolean;
  describedBy?: string;
  labelledBy: string;
}

/** Radio-card grid; arrow keys move between options as with native radios. */
export function CategoryPicker({
  name,
  value,
  onChange,
  invalid,
  describedBy,
  labelledBy,
}: CategoryPickerProps) {
  return (
    <div
      role="radiogroup"
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      aria-invalid={invalid || undefined}
      className="grid grid-cols-2 gap-2 sm:grid-cols-3"
    >
      {BUSINESS_CATEGORIES.map(({ value: option, label }) => {
        const Icon = CATEGORY_ICONS[option];
        const checked = value === option;
        return (
          <label
            key={option}
            className={cn(
              "relative flex cursor-pointer items-center gap-2.5 rounded-lg border bg-surface px-3 py-2.5 text-sm font-medium transition-[border-color,background-color,box-shadow]",
              "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-teal-600",
              checked
                ? "border-forest-800 bg-forest-50 text-forest-800 shadow-[inset_0_0_0_1px_var(--color-forest-800)]"
                : invalid
                  ? "border-danger-600/50 text-ink-soft hover:border-line-strong"
                  : "border-line text-ink-soft hover:border-line-strong hover:bg-subtle",
            )}
          >
            <input
              type="radio"
              name={name}
              value={option}
              checked={checked}
              onChange={() => onChange(option)}
              className="sr-only"
            />
            <Icon className={cn("size-4 shrink-0", checked ? "text-forest-800" : "text-faint")} aria-hidden="true" />
            {label}
          </label>
        );
      })}
    </div>
  );
}
