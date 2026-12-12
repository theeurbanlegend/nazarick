import { Suspense } from "react";
import type { Metadata } from "next";
import { PageSkeleton } from "@/components/dashboard/page-skeleton";
import { CustomersScreen } from "@/components/dashboard/customers/customers-screen";

export const metadata: Metadata = { title: "Customers" };

export default function CustomersPage() {
  return (
    // CustomersScreen reads ?campaign= with useSearchParams.
    <Suspense fallback={<PageSkeleton />}>
      <CustomersScreen />
    </Suspense>
  );
}
