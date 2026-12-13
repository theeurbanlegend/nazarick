"use client";

import { env } from "@/lib/env";
import { useServiceStatus, type ServiceStatus } from "@/lib/use-service-status";
import { cn } from "@/lib/cn";

const LABELS: Record<ServiceStatus, string> = {
  checking: "Checking service…",
  normal: "Service normal",
  waking: "Service is waking up…",
  degraded: "Cardano connection is down",
  down: "Service unreachable",
};

const DOTS: Record<ServiceStatus, string> = {
  checking: "bg-faint",
  normal: "bg-success-600",
  waking: "bg-warning-500 animate-pulse",
  degraded: "bg-warning-500",
  down: "bg-danger-600",
};

/** A small live indicator for footers and the sidebar. Hidden on in-browser sample data. */
export function ServiceStatusPill({ className }: { className?: string }) {
  const status = useServiceStatus();
  if (env.apiMode === "mock") return null;
  return (
    <span role="status" className={cn("inline-flex items-center gap-2 text-xs text-muted", className)}>
      <span className={cn("size-2 shrink-0 rounded-full", DOTS[status])} aria-hidden="true" />
      {LABELS[status]}
    </span>
  );
}

const BANNERS: Partial<Record<ServiceStatus, string>> = {
  waking: "The service is waking up after a quiet spell. This can take up to a minute.",
  down: "We can't reach the service right now. We'll keep trying.",
  degraded: "The connection to Cardano is down. Points are still recorded and will be sent once it's back.",
};

/** A page-wide notice while the backend is waking, unreachable or cut off from the chain. */
export function ServiceBanner() {
  const status = useServiceStatus();
  const message = BANNERS[status];
  if (env.apiMode === "mock" || !message) return null;
  return (
    <div role="status" className="bg-warning-50 px-4 py-2 text-center text-[13px] font-medium text-warning-700">
      {message}
    </div>
  );
}
