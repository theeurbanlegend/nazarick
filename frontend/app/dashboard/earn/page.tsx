import { Suspense } from "react";
import type { Metadata } from "next";
import { EarnScreen } from "@/components/dashboard/earn/earn-screen";
import { PageSkeleton } from "@/components/dashboard/page-skeleton";

export const metadata: Metadata = { title: "Record a visit" };

export default function EarnPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <EarnScreen />
    </Suspense>
  );
}
