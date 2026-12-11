import { cn } from "@/lib/cn";

/**
 * JiraniPoints mark: a three-quarter progress ring with the next point waiting in the gap:
 * the idea of "the next visit completes the reward".
 */
export function LogoMark({ className, inverse }: { className?: string; inverse?: boolean }) {
  return (
    <svg viewBox="0 0 32 32" className={cn("size-8", className)} aria-hidden="true">
      <rect width="32" height="32" rx="9" fill={inverse ? "#C7E9A5" : "#123C32"} />
      <path
        d="M16 8.5a7.5 7.5 0 1 1-7.5 7.5"
        fill="none"
        stroke={inverse ? "#123C32" : "#C7E9A5"}
        strokeWidth="3.2"
        strokeLinecap="round"
      />
      <circle cx="10.7" cy="10.7" r="2.1" fill={inverse ? "#087E8B" : "#ffffff"} />
    </svg>
  );
}
