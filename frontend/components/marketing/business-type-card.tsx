import type { LucideIcon } from "lucide-react";

interface BusinessTypeCardProps {
  Icon: LucideIcon;
  name: string;
  example: string;
}

export function BusinessTypeCard({ Icon, name, example }: BusinessTypeCardProps) {
  return (
    <li className="flex items-start gap-4 rounded-xl border border-line bg-surface p-5 shadow-card transition-[border-color,box-shadow] duration-200 hover:border-forest-100 hover:shadow-raised">
      <span className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-teal-50 text-teal-700">
        <Icon className="size-5" aria-hidden="true" />
      </span>
      <div>
        <h3 className="font-semibold text-ink">{name}</h3>
        <p className="mt-1 text-[15px] leading-6 text-muted">{example}</p>
      </div>
    </li>
  );
}
