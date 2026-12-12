import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ChartNoAxesColumnIncreasing } from "lucide-react";
import { ComingSoon } from "@/components/dashboard/coming-soon";
import { buttonVariants } from "@/components/ui/button-variants";
import { PageHeader } from "@/components/ui/page-header";
import { ROUTES } from "@/lib/constants";

export const metadata: Metadata = { title: "Analytics" };

export default function AnalyticsPage() {
  return (
    <div className="space-y-6">
      <PageHeader title="Analytics" description="Is your loyalty programme bringing customers back?" />
      <ComingSoon
        Icon={ChartNoAxesColumnIncreasing}
        title="Programme analytics"
        description="The Overview already tracks this week's activity. Deeper trends are on the way."
        features={[
          "Customer acquisition over time",
          "Returning-customer rate by week",
          "Points earned vs redeemed trends",
          "Most popular rewards and campaign performance",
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
