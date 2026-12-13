"use client";

import { useEffect, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Spinner } from "@/components/ui/spinner";
import { ROUTES } from "@/lib/constants";
import { useSession } from "@/lib/session";

/**
 * Client-side guard for merchant pages: waits for session restore, else sends to /login.
 *
 * `children` stay in the tree (hidden) while the session resolves: with Cache
 * Components, a layout must always render its child segment so Next.js can
 * validate instant navigation. Screens don't fetch until a token exists.
 */
export function RequireSession({ children }: { children: ReactNode }) {
  const { status } = useSession();
  const router = useRouter();
  const ready = status === "authenticated";

  useEffect(() => {
    if (status === "anonymous") router.replace(ROUTES.login);
  }, [status, router]);

  return (
    <>
      {!ready ? (
        <div className="flex flex-1 items-center justify-center py-32 text-forest-800">
          <Spinner className="size-6" label="Loading your account" />
        </div>
      ) : null}
      <div hidden={!ready} className="w-full">
        {children}
      </div>
    </>
  );
}
