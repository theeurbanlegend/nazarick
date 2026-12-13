import { Suspense } from "react";
import type { Metadata } from "next";
import { JoinScreen } from "@/components/portal/join-screen";
import { PortalSkeleton } from "@/components/portal/portal-skeleton";

export const metadata: Metadata = { title: "Join a loyalty programme" };

export default function JoinPage() {
  return (
    <Suspense fallback={<PortalSkeleton />}>
      <JoinScreen />
    </Suspense>
  );
}
