import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Gift } from "lucide-react";
import { ComingSoon } from "@/components/dashboard/coming-soon";
import { buttonVariants } from "@/components/ui/button-variants";
import { PageHeader } from "@/components/ui/page-header";
import { ROUTES } from "@/lib/constants";

export const metadata: Metadata = { title: "Rewards" };

export default function RewardsPage() {
  return (
    <div className="space-y-6">
      <PageHeader title="Rewards" description="What your customers can redeem, and how often they do." />
      <ComingSoon
        Icon={Gift}
        title="Rewards and redemptions"
        description="Redeem rewards at the counter and see which rewards bring customers back."
        features={[
          "Find a customer by QR code or customer code",
          "See which rewards they can redeem right now",
          "Redeem in one tap: each reward can only be claimed once",
          "Clear messages for insufficient or still-confirming points",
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
