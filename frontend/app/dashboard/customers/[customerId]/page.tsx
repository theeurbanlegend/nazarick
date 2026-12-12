import { Suspense } from "react";
import type { Metadata } from "next";
import { PageSkeleton } from "@/components/dashboard/page-skeleton";
import { CustomerProfileScreen } from "@/components/dashboard/customers/customer-profile-screen";

export const metadata: Metadata = { title: "Customer" };

/** The screen reads the id with useParams (inside Suspense, as dynamic params are request-time) and loads the customer on the client. */
export default function CustomerPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <CustomerProfileScreen />
    </Suspense>
  );
}
