import { Suspense } from "react";
import type { Metadata } from "next";
import { PageSkeleton } from "@/components/dashboard/page-skeleton";
import { TransactionsScreen } from "@/components/dashboard/transactions/transactions-screen";

export const metadata: Metadata = { title: "Transactions" };

export default function TransactionsPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <TransactionsScreen />
    </Suspense>
  );
}
