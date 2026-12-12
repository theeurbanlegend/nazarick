"use client";

import { useCallback } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

/** Keeps the selected customer in the URL (?customer=) so a refresh or shared link keeps the screen. */
export function useCustomerParam() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const customerId = params.get("customer");
  const setCustomerId = useCallback(
    (id: string | null) =>
      router.replace(id ? `${pathname}?customer=${encodeURIComponent(id)}` : pathname, { scroll: false }),
    [router, pathname],
  );
  return [customerId, setCustomerId] as const;
}
