"use client";

import { useCallback, useEffect, useState } from "react";
import { Gift, Repeat, Sparkles, Users } from "lucide-react";
import { useApi } from "@/api/api-provider";
import { ErrorState } from "@/components/ui/error-state";
import { authErrorMessage } from "@/lib/auth-errors";
import { computeDashboardMetrics, type DashboardMetrics } from "@/lib/dashboard-metrics";
import { loadDashboardData, type DashboardData } from "@/lib/dashboard-data";
import { formatNumber } from "@/lib/format";
import { useSession } from "@/lib/session";
import { ActiveCampaigns } from "./active-campaigns";
import { ActivityChart } from "./activity-chart";
import { FirstCampaignPanel } from "./first-campaign-panel";
import { MetricCard } from "./metric-card";
import { OverviewSkeleton } from "./overview-skeleton";
import { RecentActivity } from "./recent-activity";
import { WelcomeHeader } from "./welcome-header";

type State =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; data: DashboardData; metrics: DashboardMetrics };

export function OverviewScreen() {
  const api = useApi();
  const { token, business } = useSession();
  const [state, setState] = useState<State>({ status: "loading" });
  const [retrying, setRetrying] = useState(false);

  const load = useCallback(async () => {
    if (!token) return;
    try {
      const data = await loadDashboardData(api, token);
      const metrics = computeDashboardMetrics(data.events, data.campaigns, data.overview, data.loadedAt);
      setState({ status: "ready", data, metrics });
    } catch (error) {
      setState({ status: "error", message: authErrorMessage(error) });
    }
  }, [api, token]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch on mount; state is set after the request resolves
    void load();
  }, [load]);

  async function retry() {
    setRetrying(true);
    await load();
    setRetrying(false);
  }

  const businessName = business?.name ?? "there";

  if (state.status === "loading") return <OverviewSkeleton />;

  if (state.status === "error") {
    return (
      <div className="space-y-6">
        <WelcomeHeader businessName={businessName} />
        <ErrorState
          title="We couldn't load your dashboard"
          message={state.message}
          onRetry={() => void retry()}
          retrying={retrying}
        />
      </div>
    );
  }

  const { data, metrics } = state;
  const hasCampaigns = data.campaigns.length > 0;

  return (
    <div className="space-y-6 animate-fade-up">
      <WelcomeHeader businessName={businessName} />

      {!hasCampaigns ? <FirstCampaignPanel /> : null}

      <section aria-label="Key metrics" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label="Total customers"
          value={formatNumber(metrics.totalCustomers)}
          Icon={Users}
          delta={metrics.newCustomersThisWeek}
          deltaLabel={metrics.newCustomersThisWeek ? `+${metrics.newCustomersThisWeek}` : "0"}
          caption="new this week"
        />
        <MetricCard
          label="Points issued"
          value={formatNumber(metrics.pointsIssued)}
          Icon={Sparkles}
          delta={metrics.pointsIssuedChange.delta}
          deltaLabel={metrics.pointsIssuedChange.label}
          caption={metrics.pointsIssuedChange.caption}
        />
        <MetricCard
          label="Rewards redeemed"
          value={formatNumber(metrics.rewardsRedeemed)}
          Icon={Gift}
          delta={metrics.rewardsRedeemedChange.delta}
          deltaLabel={metrics.rewardsRedeemedChange.label}
          caption={metrics.rewardsRedeemedChange.caption}
        />
        <MetricCard
          label="Returning customers"
          value={formatNumber(metrics.returningCustomers)}
          aside={metrics.returningRate === null ? undefined : `${metrics.returningRate}% of members`}
          Icon={Repeat}
          delta={metrics.returningChange.delta}
          deltaLabel={metrics.returningChange.label}
          caption={metrics.returningChange.caption}
        />
      </section>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <ActivityChart week={metrics.week} />
        <ActiveCampaigns campaigns={data.campaigns} perCampaign={metrics.perCampaign} />
      </div>

      <RecentActivity events={data.overview.recentEvents} now={data.loadedAt} />
    </div>
  );
}
