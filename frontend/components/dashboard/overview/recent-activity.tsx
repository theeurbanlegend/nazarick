import Link from "next/link";
import { ArrowRight, ReceiptText } from "lucide-react";
import type { LoyaltyEvent } from "@/api/types";
import { ChainStatusBadge } from "@/components/ui/chain-status-badge";
import { EmptyState } from "@/components/ui/empty-state";
import { ROUTES } from "@/lib/constants";
import { formatDateTime, formatRelative } from "@/lib/format";
import { CustomerAvatar } from "./customer-avatar";
import { activityLabel } from "./event-labels";
import { PointsDelta } from "./points-delta";

interface RecentActivityProps {
  events: LoyaltyEvent[];
  now: number;
}

export function RecentActivity({ events, now }: RecentActivityProps) {
  return (
    <section aria-labelledby="recent-heading" className="rounded-xl border border-line bg-surface shadow-card">
      <div className="flex items-center justify-between gap-3 px-5 pb-3 pt-5 sm:px-6">
        <div>
          <h2 id="recent-heading" className="text-base font-semibold text-ink">
            Recent activity
          </h2>
          <p className="mt-0.5 text-[13px] text-muted">Latest visits and redemptions</p>
        </div>
        {events.length ? (
          <Link
            href={ROUTES.transactions}
            className="inline-flex items-center gap-1 rounded-md text-sm font-medium text-teal-700 hover:underline"
          >
            View all
            <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        ) : null}
      </div>

      {events.length === 0 ? (
        <EmptyState
          Icon={ReceiptText}
          title="No activity yet"
          description="When staff record a visit or redeem a reward, it will appear here."
        />
      ) : (
        <>
          {/* md+: table */}
          <div className="hidden md:block">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-y border-line bg-canvas text-left text-xs text-muted">
                  <th scope="col" className="px-6 py-2.5 font-medium">Customer</th>
                  <th scope="col" className="px-3 py-2.5 font-medium">Activity</th>
                  <th scope="col" className="px-3 py-2.5 text-right font-medium">Points</th>
                  <th scope="col" className="px-3 py-2.5 font-medium">Date</th>
                  <th scope="col" className="px-6 py-2.5 font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {events.map((e) => (
                  <tr key={e.id} className="border-b border-line transition-colors last:border-0 hover:bg-canvas/70">
                    <td className="px-6 py-3">
                      <span className="flex items-center gap-3">
                        <CustomerAvatar id={e.customerId} name={e.customerDisplayName} />
                        <span className="font-medium text-ink">{e.customerDisplayName}</span>
                      </span>
                    </td>
                    <td className="px-3 py-3 text-ink-soft">{activityLabel(e)}</td>
                    <td className="px-3 py-3 text-right">
                      <PointsDelta delta={e.pointsDelta} />
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 text-muted">
                      <time dateTime={e.createdAt} title={formatDateTime(e.createdAt)}>
                        {formatRelative(e.createdAt, now)}
                      </time>
                    </td>
                    <td className="px-6 py-3">
                      <ChainStatusBadge status={e.chainTx.status} compact />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* < md: cards */}
          <ul className="divide-y divide-line border-t border-line md:hidden">
            {events.map((e) => (
              <li key={e.id} className="flex items-start gap-3 px-5 py-3.5">
                <CustomerAvatar id={e.customerId} name={e.customerDisplayName} className="mt-0.5" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-3">
                    <p className="truncate text-sm font-medium text-ink">{e.customerDisplayName}</p>
                    <PointsDelta delta={e.pointsDelta} />
                  </div>
                  <p className="text-[13px] text-muted">
                    {activityLabel(e)} ·{" "}
                    <time dateTime={e.createdAt}>{formatRelative(e.createdAt, now)}</time>
                  </p>
                  <div className="mt-1.5">
                    <ChainStatusBadge status={e.chainTx.status} compact />
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
