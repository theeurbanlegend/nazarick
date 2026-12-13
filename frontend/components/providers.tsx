"use client";

import type { ReactNode } from "react";
import { Toaster } from "sonner";
import { ApiProvider } from "@/api/api-provider";
import { ServiceBanner } from "@/components/ui/service-status";
import { SessionProvider } from "@/lib/session";

export function Providers({ children }: { children: ReactNode }) {
  return (
    <ApiProvider>
      <ServiceBanner />
      <SessionProvider>{children}</SessionProvider>
      <Toaster
        position="top-center"
        toastOptions={{
          classNames: {
            toast:
              "!rounded-xl !border !border-line !bg-surface !text-ink !shadow-pop !font-sans !gap-3",
            title: "!text-sm !font-medium",
            description: "!text-[13px] !text-muted",
            success: "[&_[data-icon]]:!text-success-600",
            error: "[&_[data-icon]]:!text-danger-600",
          },
        }}
      />
    </ApiProvider>
  );
}
