import type { ComponentProps } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/cn";

const badgeVariants = cva(
  "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full font-medium [&_svg]:size-3.5",
  {
    variants: {
      tone: {
        neutral: "bg-subtle text-ink-soft ring-1 ring-inset ring-line",
        brand: "bg-forest-50 text-forest-700 ring-1 ring-inset ring-forest-100",
        accent: "bg-lime-200 text-forest-800",
        success: "bg-success-50 text-success-700 ring-1 ring-inset ring-success-600/15",
        warning: "bg-warning-50 text-warning-700 ring-1 ring-inset ring-warning-500/25",
        danger: "bg-danger-50 text-danger-700 ring-1 ring-inset ring-danger-600/15",
        info: "bg-info-50 text-info-700 ring-1 ring-inset ring-teal-600/15",
      },
      size: {
        sm: "px-2 py-0.5 text-xs",
        md: "px-2.5 py-1 text-[13px]",
      },
    },
    defaultVariants: { tone: "neutral", size: "sm" },
  },
);

export type BadgeTone = NonNullable<VariantProps<typeof badgeVariants>["tone"]>;

export function Badge({
  className,
  tone,
  size,
  ...props
}: ComponentProps<"span"> & VariantProps<typeof badgeVariants>) {
  return <span className={cn(badgeVariants({ tone, size }), className)} {...props} />;
}
