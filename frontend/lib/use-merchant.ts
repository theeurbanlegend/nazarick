"use client";

import { useMemo } from "react";
import { useSession } from "./session";

/** The signed-in merchant, as the loyalty service needs it (null while the session loads). */
export function useMerchant(): { businessId: string; userId: string } | null {
  const { business, user } = useSession();
  const businessId = business?.id;
  const userId = user?.id;
  return useMemo(() => (businessId && userId ? { businessId, userId } : null), [businessId, userId]);
}

/** A fresh Idempotency-Key for one balance-changing request. */
export function newIdempotencyKey(): string {
  return crypto.randomUUID();
}
