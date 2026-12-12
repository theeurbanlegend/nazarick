import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

export const inputClassName = cn(
  "h-11 w-full rounded-lg border border-line bg-surface px-3.5 text-[15px] text-ink shadow-card",
  "placeholder:text-faint transition-[border-color,box-shadow] duration-150",
  "hover:border-line-strong",
  "focus:border-teal-600 focus:outline-none focus:ring-4 focus:ring-teal-600/12",
  "disabled:cursor-not-allowed disabled:bg-subtle disabled:text-muted",
  "aria-invalid:border-danger-600 aria-invalid:focus:ring-danger-600/12",
);

export function Input({ className, ...props }: ComponentProps<"input">) {
  return <input className={cn(inputClassName, className)} {...props} />;
}
