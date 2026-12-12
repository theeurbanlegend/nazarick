import type { LucideIcon } from "lucide-react";

interface ValueCardProps {
  Icon: LucideIcon;
  title: string;
  body: string;
}

export function ValueCard({ Icon, title, body }: ValueCardProps) {
  return (
    <li className="bg-forest-800 p-7 sm:p-8">
      <span className="flex size-11 items-center justify-center rounded-lg bg-lime-300 text-forest-900">
        <Icon className="size-5" aria-hidden="true" />
      </span>
      <h3 className="mt-5 text-xl font-semibold text-white">{title}</h3>
      <p className="mt-2 max-w-md text-[15px] leading-7 text-forest-100">{body}</p>
    </li>
  );
}
