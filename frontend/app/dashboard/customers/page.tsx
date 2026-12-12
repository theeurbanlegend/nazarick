import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Users } from "lucide-react";
import { ComingSoon } from "@/components/dashboard/coming-soon";
import { buttonVariants } from "@/components/ui/button-variants";
import { PageHeader } from "@/components/ui/page-header";
import { ROUTES } from "@/lib/constants";

export const metadata: Metadata = { title: "Customers" };

export default function CustomersPage() {
  return (
    <div className="space-y-6">
      <PageHeader title="Customers" description="Everyone who has joined your loyalty programme." />
      <ComingSoon
        Icon={Users}
        title="Customer directory"
        description="Look up any member, see their balance and how close they are to their next reward."
        features={[
          "Search and filter members",
          "Points balance, total visits and last visit",
          "Progress towards the next reward",
          "Earning and redemption history per customer",
        ]}
        actions={
          <Link href={ROUTES.dashboard} className={buttonVariants({ variant: "secondary" })}>
            <ArrowLeft aria-hidden="true" />
            Back to overview
          </Link>
        }
      />
    </div>
  );
}
