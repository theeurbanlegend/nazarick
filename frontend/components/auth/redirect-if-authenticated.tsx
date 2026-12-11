"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { ROUTES } from "@/lib/constants";
import { useSession } from "@/lib/session";

/**
 * Sends visitors with a restored session to the dashboard. Sessions created on
 * this page (a fresh sign-up showing its success screen) are left alone: only
 * a session that was already there when the page loaded triggers it.
 */
export function RedirectIfAuthenticated() {
  const { status } = useSession();
  const router = useRouter();
  const firstSettled = useRef<"authenticated" | "anonymous" | null>(null);

  useEffect(() => {
    if (status === "loading") return;
    firstSettled.current ??= status;
    if (firstSettled.current === "authenticated") router.replace(ROUTES.dashboard);
  }, [status, router]);

  return null;
}
