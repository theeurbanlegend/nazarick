"use client";

import { useState } from "react";
import { toast } from "sonner";
import type { CampaignRecord } from "@/api/loyalty-model";
import { authErrorMessage } from "@/lib/auth-errors";
import { updateCampaign } from "@/lib/merchant-store";
import { useSession } from "@/lib/session";

/** Pause / resume with a toast, then `onChanged` so the screen reloads its figures. */
export function useCampaignLifecycle(onChanged: () => void | Promise<void>) {
  const { business } = useSession();
  const [pendingId, setPendingId] = useState<string | null>(null);

  async function setLifecycle(campaign: CampaignRecord, lifecycle: "ACTIVE" | "PAUSED") {
    if (!business) return;
    setPendingId(campaign.id);
    try {
      await updateCampaign(business.id, campaign.id, { lifecycle });
      await onChanged();
      if (lifecycle === "PAUSED") {
        toast.success(`${campaign.name} paused`, {
          description: "Customers can't earn or redeem points until you resume it.",
        });
      } else {
        toast.success(`${campaign.name} resumed`, { description: "Customers can earn and redeem points again." });
      }
    } catch (error) {
      toast.error("We couldn't update the campaign", { description: authErrorMessage(error) });
    } finally {
      setPendingId(null);
    }
  }

  return { pendingId, setLifecycle };
}
