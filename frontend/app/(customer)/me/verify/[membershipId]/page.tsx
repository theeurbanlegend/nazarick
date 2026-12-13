import { Suspense } from "react";
import type { Metadata } from "next";
import { PortalSkeleton } from "@/components/portal/portal-skeleton";
import { VerifyScreen } from "@/components/portal/verify-screen";

export const metadata: Metadata = { title: "Verify on Cardano" };

export default function VerifyOnCardanoPage() {
  return (
    <Suspense fallback={<PortalSkeleton />}>
      <VerifyScreen />
    </Suspense>
  );
}
