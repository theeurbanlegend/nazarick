import { cn } from "@/lib/cn";
import { initials } from "@/lib/format";

const TONES = [
  "bg-teal-50 text-teal-700",
  "bg-lime-100 text-forest-700",
  "bg-forest-50 text-forest-700",
  "bg-warning-50 text-warning-700",
];

/** Tone follows the customer id, so a person keeps their colour everywhere. */
export function CustomerAvatar({ id, name, className }: { id: string; name: string; className?: string }) {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) | 0;
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex size-8 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold",
        TONES[Math.abs(h) % TONES.length],
        className,
      )}
    >
      {initials(name)}
    </span>
  );
}
