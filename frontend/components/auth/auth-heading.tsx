import type { ReactNode } from "react";

export function AuthHeading({ title, description }: { title: string; description?: ReactNode }) {
  return (
    <div className="space-y-2">
      <h1 className="text-[1.75rem] font-semibold leading-tight tracking-[-0.025em] text-ink">{title}</h1>
      {description ? <p className="text-[15px] leading-6 text-muted">{description}</p> : null}
    </div>
  );
}
