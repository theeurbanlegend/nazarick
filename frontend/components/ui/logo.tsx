import Link from "next/link";
import { cn } from "@/lib/cn";
import { ROUTES } from "@/lib/constants";
import { LogoMark } from "./logo-mark";

interface LogoProps {
  inverse?: boolean;
  href?: string | null;
  className?: string;
  size?: "sm" | "md";
}

export function Logo({ inverse, href = ROUTES.home, className, size = "md" }: LogoProps) {
  const content = (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <LogoMark inverse={inverse} className={size === "sm" ? "size-7" : "size-8"} />
      <span
        className={cn(
          "font-semibold tracking-[-0.02em]",
          size === "sm" ? "text-base" : "text-[17px]",
          inverse ? "text-white" : "text-forest-800",
        )}
      >
        Jirani<span className={inverse ? "text-lime-300" : "text-teal-600"}>Points</span>
      </span>
    </span>
  );
  if (!href) return content;
  return (
    <Link href={href} aria-label="JiraniPoints home" className="rounded-md">
      {content}
    </Link>
  );
}
