import { Suspense } from "react";
import type { Metadata } from "next";
import { PageSkeleton } from "@/components/dashboard/page-skeleton";
import { CampaignDetailScreen } from "@/components/dashboard/campaigns/campaign-detail-screen";

export const metadata: Metadata = { title: "Campaign" };

/** The screen reads the id with useParams (inside Suspense, as dynamic params are request-time) and loads the campaign on the client. */
export default function CampaignPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <CampaignDetailScreen />
    </Suspense>
  );
}
