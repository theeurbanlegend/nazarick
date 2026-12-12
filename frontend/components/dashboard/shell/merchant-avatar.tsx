import { cn } from "@/lib/cn";
import { initials } from "@/lib/format";

export function MerchantAvatar({ name, className }: { name: string; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex size-9 shrink-0 items-center justify-center rounded-lg bg-lime-300 text-[13px] font-semibold text-forest-900",
        className,
      )}
    >
      {initials(name)}
    </span>
  );
}
