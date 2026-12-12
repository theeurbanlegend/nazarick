import type { Metadata } from "next";
import Link from "next/link";
import { ReceiptText } from "lucide-react";
import { ComingSoon } from "@/components/dashboard/coming-soon";
import { buttonVariants } from "@/components/ui/button-variants";
import { PageHeader } from "@/components/ui/page-header";
import { ROUTES } from "@/lib/constants";

export const metadata: Metadata = { title: "Transactions" };

export default function TransactionsPage() {
  return (
    <div className="space-y-6">
      <PageHeader title="Transactions" description="Every point earned and redeemed, with its Cardano record." />
      <ComingSoon
        Icon={ReceiptText}
        title="Full transaction history"
        description="Your latest ten transactions are on the Overview. The complete, filterable history is coming next."
        features={[
          "Filter by earned, redeemed, pending, confirmed and failed",
          "Transaction details with the staff member and time",
          "Cardano status, transaction hash and explorer link once confirmed",
        ]}
        actions={
          <Link href={`${ROUTES.dashboard}#recent-heading`} className={buttonVariants({ variant: "secondary" })}>
            See recent activity
          </Link>
        }
      />
    </div>
  );
}
