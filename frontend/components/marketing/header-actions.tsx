"use client";

import Link from "next/link";
import { ArrowRight, LayoutDashboard } from "lucide-react";
import { buttonVariants } from "@/components/ui/button-variants";
import { cn } from "@/lib/cn";
import { ROUTES } from "@/lib/constants";
import { useSession } from "@/lib/session";

/** Log in / Start for free, or a dashboard shortcut when already signed in. */
export function HeaderActions({ stacked, onNavigate }: { stacked?: boolean; onNavigate?: () => void }) {
  const { status } = useSession();

  if (status === "authenticated") {
    return (
      <Link
        href={ROUTES.dashboard}
        onClick={onNavigate}
        className={buttonVariants({ size: stacked ? "lg" : "sm", block: stacked })}
      >
        <LayoutDashboard aria-hidden="true" />
        Go to dashboard
      </Link>
    );
  }

  return (
    <div className={cn("flex items-center gap-2", stacked && "flex-col-reverse items-stretch gap-3")}>
      <Link
        href={ROUTES.login}
        onClick={onNavigate}
        className={buttonVariants({
          variant: stacked ? "secondary" : "ghost",
          size: stacked ? "lg" : "sm",
          block: stacked,
        })}
      >
        Log in
      </Link>
      <Link
        href={ROUTES.register}
        onClick={onNavigate}
        className={buttonVariants({ size: stacked ? "lg" : "sm", block: stacked })}
      >
        Start for free
        <ArrowRight aria-hidden="true" />
      </Link>
    </div>
  );
}
