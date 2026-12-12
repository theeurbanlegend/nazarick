import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Megaphone } from "lucide-react";
import { ComingSoon } from "@/components/dashboard/coming-soon";
import { buttonVariants } from "@/components/ui/button-variants";
import { PageHeader } from "@/components/ui/page-header";
import { ROUTES } from "@/lib/constants";

export const metadata: Metadata = { title: "Create campaign" };

export default function NewCampaignPage() {
  return (
    <div className="space-y-6">
      <PageHeader title="Create a campaign" description="Four short steps, then your QR code is ready to print." />
      <ComingSoon
        Icon={Megaphone}
        title="Campaign builder"
        description="The guided builder is next on our list. Here's how it will work."
        features={[
          "1. Details: name, description and terms",
          "2. Earning rules: points per visit or per KSh spent",
          "3. Rewards: what customers win and how many points it takes",
          "4. Review and publish: get a QR code and a shareable join link",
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
