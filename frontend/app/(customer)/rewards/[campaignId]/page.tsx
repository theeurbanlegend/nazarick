import { Suspense } from "react";
import type { Metadata } from "next";
import { PortalScreen } from "@/components/portal/portal-screen";
import { PortalSkeleton } from "@/components/portal/portal-skeleton";

export const metadata: Metadata = { title: "My loyalty card" };

export default function RewardsPortalPage() {
  return (
    <Suspense fallback={<PortalSkeleton />}>
      <PortalScreen />
    </Suspense>
  );
}
