import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { CircleCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";

interface ComingSoonProps {
  Icon: LucideIcon;
  title: string;
  description: string;
  features: string[];
  actions?: ReactNode;
}

/** Honest placeholder for sections that arrive in a later release. */
export function ComingSoon({ Icon, title, description, features, actions }: ComingSoonProps) {
  return (
    <section className="overflow-hidden rounded-xl border border-line bg-surface shadow-card">
      <div className="grid gap-8 p-6 sm:p-8 lg:grid-cols-[1fr_1fr] lg:items-center">
        <div>
          <span className="flex size-12 items-center justify-center rounded-xl bg-forest-800 text-lime-300">
            <Icon className="size-5" aria-hidden="true" />
          </span>
          <Badge tone="info" className="mt-5">
            Coming in the next release
          </Badge>
          <h2 className="mt-3 text-xl font-semibold tracking-tight text-ink">{title}</h2>
          <p className="mt-2 max-w-md text-[15px] leading-6 text-muted">{description}</p>
          {actions ? <div className="mt-6 flex flex-wrap gap-2.5">{actions}</div> : null}
        </div>
        <ul className="space-y-3 rounded-xl border border-line bg-canvas p-5">
          <li className="text-xs font-semibold uppercase tracking-[0.12em] text-faint">What you&apos;ll be able to do</li>
          {features.map((f) => (
            <li key={f} className="flex gap-3 text-sm text-ink-soft">
              <CircleCheck className="mt-0.5 size-4 shrink-0 text-teal-600" aria-hidden="true" />
              {f}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
