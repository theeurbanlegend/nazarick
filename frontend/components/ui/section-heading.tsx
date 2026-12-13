import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

interface SectionHeadingProps {
  eyebrow: string;
  title: ReactNode;
  description?: ReactNode;
  align?: "center" | "left";
  inverse?: boolean;
  id?: string;
  className?: string;
}

export function SectionHeading({
  eyebrow,
  title,
  description,
  align = "center",
  inverse,
  id,
  className,
}: SectionHeadingProps) {
  return (
    <div
      className={cn(
        "flex max-w-2xl flex-col gap-3",
        align === "center" && "mx-auto items-center text-center",
        className,
      )}
    >
      <p
        className={cn(
          "text-[13px] font-semibold uppercase tracking-[0.14em]",
          inverse ? "text-lime-300" : "text-teal-700",
        )}
      >
        {eyebrow}
      </p>
      <h2
        id={id}
        className={cn(
          "text-3xl font-semibold leading-[1.12] sm:text-4xl",
          inverse ? "text-white" : "text-ink",
        )}
      >
        {title}
      </h2>
      {description ? (
        <p className={cn("text-base leading-7 sm:text-lg", inverse ? "text-forest-100" : "text-muted")}>
          {description}
        </p>
      ) : null}
    </div>
  );
}
