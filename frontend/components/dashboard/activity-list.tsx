import Link from "next/link";
import type { LoyaltyEvent } from "@/api/types";
import { ChainStatusBadge } from "@/components/ui/chain-status-badge";
import { ROUTES } from "@/lib/constants";
import { formatDateTime, formatRelative } from "@/lib/format";
import { CustomerAvatar } from "./overview/customer-avatar";
import { activityLabel } from "./overview/event-labels";
import { PointsDelta } from "./overview/points-delta";

interface ActivityListProps {
  events: LoyaltyEvent[];
  now: number;
  /** Show who it was (campaign pages). */
  showCustomer?: boolean;
  /** Campaign names by id, to show which campaign (customer pages). */
  campaignNames?: Map<string, string>;
  caption: string;
}

/** Loyalty events as a table (md+) or cards (small screens), like Recent activity. */
export function ActivityList({ events, now, showCustomer, campaignNames, caption }: ActivityListProps) {
  const campaign = (e: LoyaltyEvent) => campaignNames?.get(e.campaignId) ?? "Campaign";
  return (
    <>
      <div className="hidden md:block">
        <table className="w-full text-sm">
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr className="border-y border-line bg-canvas text-left text-xs text-muted">
              {showCustomer ? <th scope="col" className="px-6 py-2.5 font-medium">Customer</th> : null}
              <th scope="col" className={showCustomer ? "px-3 py-2.5 font-medium" : "px-6 py-2.5 font-medium"}>Activity</th>
              {campaignNames ? <th scope="col" className="px-3 py-2.5 font-medium">Campaign</th> : null}
              <th scope="col" className="px-3 py-2.5 text-right font-medium">Points</th>
              <th scope="col" className="px-3 py-2.5 font-medium">Date</th>
              <th scope="col" className="px-6 py-2.5 font-medium">Status</th>
            </tr>
          </thead>
          <tbody>
            {events.map((e) => (
              <tr key={e.id} className="border-b border-line transition-colors last:border-0 hover:bg-canvas/70">
                {showCustomer ? (
                  <td className="px-6 py-3">
                    <Link href={ROUTES.customer(e.customerId)} className="group flex items-center gap-3">
                      <CustomerAvatar id={e.customerId} name={e.customerDisplayName} />
                      <span className="font-medium text-ink group-hover:text-teal-700 group-hover:underline">{e.customerDisplayName}</span>
                    </Link>
                  </td>
                ) : null}
                <td className={showCustomer ? "px-3 py-3 text-ink-soft" : "px-6 py-3 text-ink-soft"}>{activityLabel(e)}</td>
                {campaignNames ? <td className="px-3 py-3 text-ink-soft">{campaign(e)}</td> : null}
                <td className="px-3 py-3 text-right">
                  <PointsDelta delta={e.pointsDelta} />
                </td>
                <td className="whitespace-nowrap px-3 py-3 text-muted">
                  <time dateTime={e.createdAt} title={formatRelative(e.createdAt, now)}>
                    {formatDateTime(e.createdAt)}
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

      <ul className="divide-y divide-line border-t border-line md:hidden" aria-label={caption}>
        {events.map((e) => (
          <li key={e.id} className="flex items-start gap-3 px-5 py-3.5">
            {showCustomer ? <CustomerAvatar id={e.customerId} name={e.customerDisplayName} className="mt-0.5" /> : null}
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline justify-between gap-3">
                {showCustomer ? (
                  <Link href={ROUTES.customer(e.customerId)} className="truncate text-sm font-medium text-ink hover:underline">
                    {e.customerDisplayName}
                  </Link>
                ) : (
                  <p className="truncate text-sm font-medium text-ink">{activityLabel(e)}</p>
                )}
                <PointsDelta delta={e.pointsDelta} />
              </div>
              <p className="text-[13px] text-muted">
                {showCustomer ? `${activityLabel(e)} · ` : campaignNames ? `${campaign(e)} · ` : ""}
                <time dateTime={e.createdAt}>{formatDateTime(e.createdAt)}</time>
              </p>
              <div className="mt-1.5">
                <ChainStatusBadge status={e.chainTx.status} compact />
              </div>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
