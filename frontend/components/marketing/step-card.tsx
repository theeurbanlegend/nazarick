import type { LucideIcon } from "lucide-react";

interface StepCardProps {
  index: number;
  Icon: LucideIcon;
  title: string;
  body: string;
}

export function StepCard({ index, Icon, title, body }: StepCardProps) {
  return (
    <li className="group relative flex flex-col rounded-xl border border-line bg-canvas p-6 transition-[border-color,box-shadow,transform] duration-200 hover:-translate-y-0.5 hover:border-forest-100 hover:shadow-raised">
      <div className="flex items-center justify-between">
        <span className="flex size-11 items-center justify-center rounded-lg bg-forest-800 text-lime-300">
          <Icon className="size-5" aria-hidden="true" />
        </span>
        <span className="font-mono text-sm font-medium text-faint">0{index}</span>
      </div>
      <h3 className="mt-6 text-lg font-semibold text-ink">{title}</h3>
      <p className="mt-2 text-[15px] leading-6 text-muted">{body}</p>
    </li>
  );
}
