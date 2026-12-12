import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Megaphone, Plus } from "lucide-react";
import { ComingSoon } from "@/components/dashboard/coming-soon";
import { buttonVariants } from "@/components/ui/button-variants";
import { PageHeader } from "@/components/ui/page-header";
import { ROUTES } from "@/lib/constants";

export const metadata: Metadata = { title: "Campaigns" };

export default function CampaignsPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Campaigns"
        description="Set how customers earn points and what they can redeem."
        actions={
          <Link href={ROUTES.newCampaign} className={buttonVariants()}>
            <Plus aria-hidden="true" />
            Create campaign
          </Link>
        }
      />
      <ComingSoon
        Icon={Megaphone}
        title="Campaign management"
        description="Your active campaign is already summarised on the Overview. Full campaign management is the next thing we're building."
        features={[
          "Filter campaigns by Active, Paused and Completed",
          "See participants, points issued and reward thresholds",
          "Pause or resume a campaign in one tap",
          "Download the join QR code and share the join link",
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
