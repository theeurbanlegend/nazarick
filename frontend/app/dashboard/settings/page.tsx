import type { Metadata } from "next";
import { BusinessProfileCard } from "@/components/dashboard/settings/business-profile-card";
import { PageHeader } from "@/components/ui/page-header";

export const metadata: Metadata = { title: "Settings" };

export default function SettingsPage() {
  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader title="Settings" description="Your business details and account." />
      <BusinessProfileCard />
    </div>
  );
}
