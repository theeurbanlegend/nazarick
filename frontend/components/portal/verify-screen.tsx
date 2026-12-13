"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { ArrowLeft, Hourglass, KeyRound } from "lucide-react";
import { useApi } from "@/api/api-provider";
import { ErrorState } from "@/components/ui/error-state";
import { EmptyState } from "@/components/ui/empty-state";
import { ROUTES } from "@/lib/constants";
import { getCustomerToken } from "@/lib/customer-session";
import { useResource } from "@/lib/use-resource";
import { PortalSkeleton } from "./portal-skeleton";
import { TokenHoldingCard } from "./token-holding-card";

/**
 * "Verify on Cardano" for one membership: GET
 * /customer/me/memberships/{membershipId}/holding with the customer's token.
 */
export function VerifyScreen() {
  const { membershipId: rawId } = useParams<{ membershipId: string }>();
  const membershipId = decodeURIComponent(rawId);
  const campaignId = useSearchParams().get("campaign");
  const backHref = campaignId ? ROUTES.portal(campaignId) : null;
  const [token, setToken] = useState<string | null | undefined>(undefined);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read the token kept on this device once
    setToken(getCustomerToken());
  }, []);

  return (
    <div className="space-y-4 animate-fade-up">
      {backHref ? (
        <Link href={backHref} className="inline-flex items-center gap-1.5 text-sm font-medium text-teal-700 hover:underline">
          <ArrowLeft className="size-4" aria-hidden="true" />
          Back to my card
        </Link>
      ) : null}
      <div>
        <h1 className="text-lg font-semibold text-ink">Verify on Cardano</h1>
        <p className="mt-0.5 text-sm text-muted">See your points on Cardano&apos;s public record.</p>
      </div>
      {token === undefined ? (
        <PortalSkeleton />
      ) : token === null ? (
        <div className="rounded-2xl border border-line bg-surface shadow-card">
          <EmptyState
            Icon={KeyRound}
            title="Open your loyalty card first"
            description="Open your card on this phone, then choose Verify on Cardano."
          />
        </div>
      ) : (
        <Holding token={token} membershipId={membershipId} />
      )}
    </div>
  );
}

function Holding({ token, membershipId }: { token: string; membershipId: string }) {
  const api = useApi();
  const loader = useMemo(() => () => api.getTokenHolding(token, membershipId), [api, token, membershipId]);
  const { state, retry, retrying } = useResource(loader);

  if (state.status === "loading") return <PortalSkeleton />;
  if (state.status === "error") {
    return state.notFound ? (
      <div className="rounded-2xl border border-line bg-surface shadow-card">
        <EmptyState
          Icon={Hourglass}
          title="Your points will appear on Cardano with the next batch."
          description="Your latest loyalty activity is waiting to be included in a Cardano batch. Batches are sent regularly, so check back soon. Your points are safe and you can keep earning."
        />
      </div>
    ) : (
      <ErrorState title="We couldn't check Cardano" message={state.message} onRetry={() => void retry()} retrying={retrying} />
    );
  }
  return <TokenHoldingCard holding={state.data} />;
}
