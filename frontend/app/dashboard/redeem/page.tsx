import { Suspense } from "react";
import type { Metadata } from "next";
import { PageSkeleton } from "@/components/dashboard/page-skeleton";
import { RedeemScreen } from "@/components/dashboard/redeem/redeem-screen";

export const metadata: Metadata = { title: "Redeem a reward" };

export default function RedeemPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <RedeemScreen />
    </Suspense>
  );
}
