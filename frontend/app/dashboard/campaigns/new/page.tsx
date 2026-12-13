import type { Metadata } from "next";
import { CampaignWizard } from "@/components/dashboard/campaigns/campaign-wizard";

export const metadata: Metadata = { title: "Create campaign" };

export default function NewCampaignPage() {
  return <CampaignWizard />;
}
