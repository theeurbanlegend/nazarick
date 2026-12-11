"use client";

import { useEffect, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Spinner } from "@/components/ui/spinner";
import { ROUTES } from "@/lib/constants";
import { useSession } from "@/lib/session";

/** Client-side guard for merchant pages: waits for session restore, else sends to /login. */
export function RequireSession({ children }: { children: ReactNode }) {
  const { status } = useSession();
  const router = useRouter();

  useEffect(() => {
    if (status === "anonymous") router.replace(ROUTES.login);
  }, [status, router]);

  if (status !== "authenticated") {
    return (
      <div className="flex flex-1 items-center justify-center py-32 text-forest-800">
        <Spinner className="size-6" label="Loading your account" />
      </div>
    );
  }
  return <>{children}</>;
}
