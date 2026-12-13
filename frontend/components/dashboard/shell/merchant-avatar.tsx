import { cn } from "@/lib/cn";
import { initials } from "@/lib/format";

/** The business logo when one is set, otherwise its initials. */
export function MerchantAvatar({ name, logoUrl, className }: { name: string; logoUrl?: string | null; className?: string }) {
  if (logoUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- merchant logo (data URL or remote)
      <img
        src={logoUrl}
        alt=""
        className={cn("size-9 shrink-0 rounded-lg border border-line bg-surface object-cover", className)}
      />
    );
  }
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
