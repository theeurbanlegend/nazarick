import { cva, type VariantProps } from "class-variance-authority";

/** Shared so links (<Link className={buttonVariants()}>) look like buttons. */
export const buttonVariants = cva(
  [
    "inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg font-medium",
    "transition-[background-color,color,border-color,box-shadow,transform] duration-150",
    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600",
    "active:translate-y-px disabled:pointer-events-none disabled:opacity-55",
    "[&_svg]:pointer-events-none [&_svg]:shrink-0",
  ],
  {
    variants: {
      variant: {
        primary:
          "bg-forest-800 text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.08)] hover:bg-forest-700",
        secondary:
          "border border-line bg-surface text-ink shadow-card hover:border-line-strong hover:bg-subtle",
        accent: "bg-lime-300 text-forest-900 hover:bg-lime-400",
        teal: "bg-teal-600 text-white hover:bg-teal-700",
        ghost: "text-ink-soft hover:bg-forest-50 hover:text-forest-800",
        "ghost-inverse": "text-forest-100 hover:bg-white/10 hover:text-white",
        link: "h-auto px-0 text-teal-700 underline-offset-4 hover:underline",
      },
      size: {
        sm: "h-9 px-3 text-sm [&_svg]:size-4",
        md: "h-11 px-4 text-sm [&_svg]:size-4",
        lg: "h-12 px-6 text-base [&_svg]:size-5",
        icon: "size-10 [&_svg]:size-5",
      },
      block: { true: "w-full" },
    },
    compoundVariants: [{ variant: "link", className: "h-auto px-0" }],
    defaultVariants: { variant: "primary", size: "md" },
  },
);

export type ButtonVariantProps = VariantProps<typeof buttonVariants>;
