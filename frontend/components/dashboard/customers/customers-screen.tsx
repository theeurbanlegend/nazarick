"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Repeat, SearchX, UserCheck, Users, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { FilterChips } from "@/components/ui/filter-chips";
import { PageHeader } from "@/components/ui/page-header";
import { Pagination } from "@/components/ui/pagination";
import { SearchInput } from "@/components/ui/search-input";
import { Select } from "@/components/ui/select";
import { ROUTES } from "@/lib/constants";
import { formatDate, formatNumber, formatPhoneKe, formatRelative } from "@/lib/format";
import { ACTIVE_WINDOW_DAYS, customerTotals, type CustomerStatus, type CustomerView } from "@/lib/loyalty-derive";
import { fetchCustomers } from "@/lib/merchant-store";
import { useSession } from "@/lib/session";
import { useResource } from "@/lib/use-resource";
import { ListSkeleton } from "../list-skeleton";
import { CustomerAvatar } from "../overview/customer-avatar";
import { MetricCard } from "../overview/metric-card";
import { CustomerStatusBadge } from "./customer-status-badge";

const PAGE_SIZE = 10;

type StatusFilter = "ALL" | CustomerStatus;
type SortKey = "recent" | "name" | "points" | "visits" | "joined";

const SORTS: Record<SortKey, { label: string; compare: (a: CustomerView, b: CustomerView) => number }> = {
  recent: { label: "Last visit (newest)", compare: (a, b) => (b.lastVisitAt ?? "").localeCompare(a.lastVisitAt ?? "") },
  name: { label: "Name (A–Z)", compare: (a, b) => a.customer.name.localeCompare(b.customer.name) },
  points: { label: "Points balance", compare: (a, b) => b.balance - a.balance },
  visits: { label: "Total visits", compare: (a, b) => b.visits - a.visits },
  joined: { label: "Member since (newest)", compare: (a, b) => b.joinedAt.localeCompare(a.joinedAt) },
};

export function contactLine(v: CustomerView): string {
  if (v.customer.phone) return formatPhoneKe(v.customer.phone);
  return v.customer.email ?? "No contact details";
}

export function CustomersScreen() {
  const { business } = useSession();
  const businessId = business?.id;
  const searchParams = useSearchParams();
  const loader = useMemo(() => (businessId ? () => fetchCustomers(businessId) : null), [businessId]);
  const { state, retry, retrying } = useResource(loader);

  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<StatusFilter>("ALL");
  const [campaignId, setCampaignId] = useState(searchParams.get("campaign") ?? "ALL");
  const [sort, setSort] = useState<SortKey>("recent");
  const [page, setPage] = useState(1);

  /** Any filter change goes back to page 1. */
  function filterBy<T>(set: (v: T) => void) {
    return (v: T) => {
      set(v);
      setPage(1);
    };
  }

  const header = <PageHeader title="Customers" description="Understand your customers and build stronger relationships." />;

  if (state.status === "loading") return <ListSkeleton header={header} label="Loading your customers" rows={8} />;
  if (state.status === "error") {
    return (
      <div className="space-y-6">
        {header}
        <ErrorState title="We couldn't load your customers" message={state.message} onRetry={() => void retry()} retrying={retrying} />
      </div>
    );
  }

  const { customers, campaigns, now } = state.data;
  const totals = customerTotals(customers);
  const knownCampaign = campaignId === "ALL" || campaigns.some((c) => c.id === campaignId);
  const effectiveCampaign = knownCampaign ? campaignId : "ALL";
  const q = query.trim().toLowerCase();
  const qDigits = q.replace(/\D/g, "");

  const filtered = customers
    .filter((v) => status === "ALL" || v.status === status)
    .filter((v) => effectiveCampaign === "ALL" || v.memberships.some((m) => m.campaign.id === effectiveCampaign))
    .filter((v) => {
      if (!q) return true;
      const phone = (v.customer.phone ?? "").replace(/\D/g, "");
      const localPhone = phone.startsWith("254") ? `0${phone.slice(3)}` : phone;
      return (
        v.customer.name.toLowerCase().includes(q) ||
        (v.customer.email ?? "").toLowerCase().includes(q) ||
        (qDigits.length >= 3 && (phone.includes(qDigits) || localPhone.includes(qDigits)))
      );
    })
    .sort(SORTS[sort].compare);

  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const current = Math.min(page, pages);
  const rows = filtered.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);
  const count = (s: CustomerStatus) => customers.filter((v) => v.status === s).length;
  const filtersActive = q !== "" || status !== "ALL" || effectiveCampaign !== "ALL";

  function clearFilters() {
    setQuery("");
    setStatus("ALL");
    setCampaignId("ALL");
    setPage(1);
  }

  return (
    <div className="space-y-6 animate-fade-up">
      {header}

      <section aria-label="Customer summary" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard label="Total customers" value={formatNumber(totals.total)} Icon={Users} delta={null} deltaLabel={null} caption="across all campaigns" />
        <MetricCard label="Active customers" value={formatNumber(totals.active)} Icon={UserCheck} delta={null} deltaLabel={null} caption={`visited or joined in the last ${ACTIVE_WINDOW_DAYS} days`} />
        <MetricCard
          label="Returning customers"
          value={formatNumber(totals.returning)}
          aside={totals.total ? `${Math.round((totals.returning / totals.total) * 100)}%` : undefined}
          Icon={Repeat}
          delta={null}
          deltaLabel={null}
          caption="made 2 or more visits"
        />
        <MetricCard label="Points outstanding" value={formatNumber(totals.pointsOutstanding)} Icon={Wallet} delta={null} deltaLabel={null} caption="held in customer balances" />
      </section>

      {customers.length === 0 ? (
        <section className="rounded-xl border border-line bg-surface shadow-card">
          <EmptyState
            Icon={Users}
            title="No customers yet"
            description="Customers appear here once they join a campaign by scanning its QR code or opening its join link."
            action={
              <Link href={ROUTES.campaigns} className={buttonVariants()}>
                Go to campaigns
              </Link>
            }
          />
        </section>
      ) : (
        <section aria-labelledby="customer-list-heading" className="rounded-xl border border-line bg-surface shadow-card">
          <h2 id="customer-list-heading" className="sr-only">
            Customer list
          </h2>
          <div className="flex flex-col gap-3 border-b border-line p-4 sm:px-6 2xl:flex-row 2xl:items-center 2xl:justify-between">
            <FilterChips
              label="Filter by status"
              value={status}
              onChange={filterBy(setStatus)}
              options={[
                { value: "ALL", label: "All", count: customers.length },
                { value: "ACTIVE", label: "Active", count: count("ACTIVE") },
                { value: "INACTIVE", label: "Inactive", count: count("INACTIVE") },
              ]}
            />
            <div className="grid gap-3 sm:grid-cols-2 lg:flex lg:items-center">
              <SearchInput
                label="Search customers"
                placeholder="Search name, phone or email"
                value={query}
                onValueChange={filterBy(setQuery)}
                className="sm:col-span-2 lg:flex-1 2xl:w-72 2xl:flex-none"
              />
              <div className="lg:w-56">
                <Select aria-label="Filter by campaign" value={effectiveCampaign} onChange={(e) => filterBy(setCampaignId)(e.target.value)}>
                  <option value="ALL">All campaigns</option>
                  {campaigns.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="lg:w-56">
                <Select aria-label="Sort customers" value={sort} onChange={(e) => filterBy(setSort)(e.target.value as SortKey)}>
                  {Object.entries(SORTS).map(([key, s]) => (
                    <option key={key} value={key}>
                      Sort: {s.label}
                    </option>
                  ))}
                </Select>
              </div>
            </div>
          </div>

          {filtered.length === 0 ? (
            <EmptyState
              Icon={SearchX}
              title="No customers match"
              description="Try a different search, status or campaign."
              action={
                filtersActive ? (
                  <Button variant="secondary" size="sm" onClick={clearFilters}>
                    Clear filters
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <>
              <div className="hidden lg:block">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-line bg-canvas text-left text-xs text-muted">
                      <th scope="col" className="px-6 py-2.5 font-medium">Customer</th>
                      <th scope="col" className="px-3 py-2.5 font-medium">Phone or email</th>
                      <th scope="col" className="px-3 py-2.5 text-right font-medium">Points</th>
                      <th scope="col" className="px-3 py-2.5 text-right font-medium">Visits</th>
                      <th scope="col" className="px-3 py-2.5 font-medium">Last visit</th>
                      <th scope="col" className="px-3 py-2.5 font-medium">Member since</th>
                      <th scope="col" className="px-6 py-2.5 font-medium">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((v) => (
                      <tr key={v.customer.id} className="border-b border-line transition-colors last:border-0 hover:bg-canvas/70">
                        <td className="px-6 py-3">
                          <Link href={ROUTES.customer(v.customer.id)} className="group flex items-center gap-3">
                            <CustomerAvatar id={v.customer.id} name={v.customer.name} />
                            <span className="font-medium text-ink group-hover:text-teal-700 group-hover:underline">{v.customer.name}</span>
                          </Link>
                        </td>
                        <td className="px-3 py-3 text-ink-soft">{contactLine(v)}</td>
                        <td className="px-3 py-3 text-right font-semibold tabular-nums text-ink">{formatNumber(v.balance)}</td>
                        <td className="px-3 py-3 text-right tabular-nums text-ink-soft">{formatNumber(v.visits)}</td>
                        <td className="whitespace-nowrap px-3 py-3 text-muted">
                          {v.lastVisitAt ? (
                            <time dateTime={v.lastVisitAt} title={formatDate(v.lastVisitAt)}>
                              {formatRelative(v.lastVisitAt, now)}
                            </time>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td className="whitespace-nowrap px-3 py-3 text-muted">
                          <time dateTime={v.joinedAt}>{formatDate(v.joinedAt)}</time>
                        </td>
                        <td className="px-6 py-3">
                          <CustomerStatusBadge status={v.status} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <ul className="divide-y divide-line lg:hidden">
                {rows.map((v) => (
                  <li key={v.customer.id}>
                    <Link href={ROUTES.customer(v.customer.id)} className="flex items-start gap-3 px-4 py-3.5 transition-colors hover:bg-canvas/70 sm:px-6">
                      <CustomerAvatar id={v.customer.id} name={v.customer.name} className="mt-0.5" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline justify-between gap-3">
                          <p className="truncate text-sm font-medium text-ink">{v.customer.name}</p>
                          <p className="shrink-0 text-sm font-semibold tabular-nums text-ink">
                            {formatNumber(v.balance)}
                            <span className="ml-0.5 text-xs font-normal text-muted">pts</span>
                          </p>
                        </div>
                        <p className="truncate text-[13px] text-muted">{contactLine(v)}</p>
                        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
                          <CustomerStatusBadge status={v.status} />
                          <span>{formatNumber(v.visits)} visits</span>
                          {v.lastVisitAt ? <span>Last visit {formatRelative(v.lastVisitAt, now)}</span> : null}
                          <span>Since {formatDate(v.joinedAt)}</span>
                        </div>
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>

              <div className="border-t border-line">
                <Pagination page={current} pageSize={PAGE_SIZE} total={filtered.length} onPageChange={setPage} noun="customers" />
              </div>
            </>
          )}
        </section>
      )}
    </div>
  );
}
