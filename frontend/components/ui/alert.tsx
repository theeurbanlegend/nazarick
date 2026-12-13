import type { ReactNode } from "react";
import { CircleAlert, CircleCheck, Info, TriangleAlert } from "lucide-react";
import { cn } from "@/lib/cn";

const TONES = {
  danger: { box: "border-danger-600/20 bg-danger-50 text-danger-700", Icon: CircleAlert },
  warning: { box: "border-warning-500/30 bg-warning-50 text-warning-700", Icon: TriangleAlert },
  success: { box: "border-success-600/20 bg-success-50 text-success-700", Icon: CircleCheck },
  info: { box: "border-teal-600/20 bg-info-50 text-info-700", Icon: Info },
} as const;

interface AlertProps {
  tone?: keyof typeof TONES;
  title?: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
  className?: string;
}

export function Alert({ tone = "info", title, children, action, className }: AlertProps) {
  const { box, Icon } = TONES[tone];
  return (
    <div
      role={tone === "danger" ? "alert" : "status"}
      className={cn("flex gap-3 rounded-lg border px-3.5 py-3 text-sm animate-fade-in", box, className)}
    >
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1 space-y-0.5">
        {title ? <p className="font-medium">{title}</p> : null}
        {children ? <div className="leading-5 opacity-90">{children}</div> : null}
        {action ? <div className="pt-1.5">{action}</div> : null}
      </div>
    </div>
  );
}
