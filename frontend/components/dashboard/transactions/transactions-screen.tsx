"use client";

import { env } from "@/lib/env";
import { useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ChevronRight, ExternalLink, ReceiptText, SearchX } from "lucide-react";
import type { LoyaltyEvent } from "@/api/types";
import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";
import { ChainStatusBadge } from "@/components/ui/chain-status-badge";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { FilterChips } from "@/components/ui/filter-chips";
import { PageHeader } from "@/components/ui/page-header";
import { Pagination } from "@/components/ui/pagination";
import { SearchInput } from "@/components/ui/search-input";
import { Select } from "@/components/ui/select";
import { Sheet } from "@/components/ui/sheet";
import { ROUTES } from "@/lib/constants";
import { formatDateTime, formatNumber, formatRelative } from "@/lib/format";
import { matchesTransactionFilter, transactionReference, type TransactionFilter } from "@/lib/loyalty-reports";
import { fetchTransactions, type TransactionsData } from "@/lib/loyalty-service";
import { useSession } from "@/lib/session";
import { useMerchant } from "@/lib/use-merchant";
import { useResource } from "@/lib/use-resource";
import { ListSkeleton } from "../list-skeleton";
import { CustomerAvatar } from "../overview/customer-avatar";
import { activityLabel } from "../overview/event-labels";
import { PointsDelta } from "../overview/points-delta";

const PAGE_SIZE = 15;

const FILTERS: ReadonlyArray<{ value: TransactionFilter; label: string }> = [
  { value: "ALL", label: "All" },
  { value: "EARNED", label: "Earned" },
  { value: "REDEEMED", label: "Redeemed" },
  { value: "PENDING", label: "Pending" },
  { value: "CONFIRMED", label: "Confirmed" },
  { value: "FAILED", label: "Failed" },
];

const TYPE_LABEL: Record<LoyaltyEvent["type"], string> = {
  EARN: "Earned",
  REDEEM: "Redeemed",
  ADJUSTMENT: "Bonus",
};

export function TransactionsScreen() {
  const merchant = useMerchant();
  const loader = useMemo(() => (merchant ? () => fetchTransactions(merchant) : null), [merchant]);
  const { state, retry, retrying } = useResource(loader);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Transactions"
        description="Every point earned and redeemed, with the status of its Cardano record."
        actions={
          <Link href={ROUTES.earn} className={buttonVariants({ variant: "primary" })}>
            Record a visit
          </Link>
        }
      />
      {state.status === "loading" ? <ListSkeleton label="Loading transactions" rows={8} /> : null}
      {state.status === "error" ? (
        <ErrorState title="We couldn't load your transactions" message={state.message} onRetry={() => void retry()} retrying={retrying} />
      ) : null}
      {state.status === "ready" ? <TransactionsList data={state.data} /> : null}
    </div>
  );
}

function TransactionsList({ data }: { data: TransactionsData }) {
  const { events, campaigns, now } = data;
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const [filter, setFilter] = useState<TransactionFilter>("ALL");
  const [query, setQuery] = useState("");
  const [campaignId, setCampaignId] = useState("ALL");
  const [page, setPage] = useState(1);
  const campaignNames = useMemo(() => new Map(campaigns.map((c) => [c.id, c.name])), [campaigns]);

  const openId = params.get("event");
  const open = openId ? (events.find((e) => e.id === openId) ?? null) : null;
  const setOpen = (id: string | null) =>
    router.replace(id ? `${pathname}?event=${encodeURIComponent(id)}` : pathname, { scroll: false });

  const base = events.filter((e) => {
    if (campaignId !== "ALL" && e.campaignId !== campaignId) return false;
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      e.customerDisplayName.toLowerCase().includes(q) ||
      transactionReference(e.id).toLowerCase().includes(q) ||
      (e.purchaseReference ?? "").toLowerCase().includes(q)
    );
  });
  const filtered = base.filter((e) => matchesTransactionFilter(e, filter));
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const current = Math.min(page, pages);
  const rows = filtered.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);
  const filterBy =
    <T,>(set: (v: T) => void) =>
    (v: T) => {
      set(v);
      setPage(1);
    };
  const filtersActive = filter !== "ALL" || query.trim() !== "" || campaignId !== "ALL";

  if (events.length === 0) {
    return (
      <section className="rounded-xl border border-line bg-surface shadow-card">
        <EmptyState
          Icon={ReceiptText}
          title="No transactions yet"
          description="When you record a visit or redeem a reward, it shows up here with its Cardano status."
          action={
            <Link href={ROUTES.earn} className={buttonVariants({ variant: "primary" })}>
              Record a visit
            </Link>
          }
        />
      </section>
    );
  }

  return (
    <>
      <section aria-labelledby="tx-list-heading" className="rounded-xl border border-line bg-surface shadow-card">
        <h2 id="tx-list-heading" className="sr-only">
          Transaction list
        </h2>
        <div className="flex flex-col gap-3 border-b border-line p-4 sm:px-6 2xl:flex-row 2xl:items-center 2xl:justify-between">
          <FilterChips
            label="Filter transactions"
            value={filter}
            onChange={filterBy(setFilter)}
            options={FILTERS.map((f) => ({ ...f, count: base.filter((e) => matchesTransactionFilter(e, f.value)).length }))}
          />
          <div className="grid gap-3 sm:grid-cols-2 lg:flex lg:items-center">
            <SearchInput
              label="Search transactions"
              placeholder="Customer or reference"
              value={query}
              onValueChange={filterBy(setQuery)}
              className="lg:flex-1 2xl:w-64 2xl:flex-none"
            />
            <div className="lg:w-56">
              <Select aria-label="Filter by campaign" value={campaignId} onChange={(e) => filterBy(setCampaignId)(e.target.value)}>
                <option value="ALL">All campaigns</option>
                {campaigns.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </div>
          </div>
        </div>

        {filtered.length === 0 ? (
          <EmptyState
            Icon={SearchX}
            title="No transactions match"
            description="Try a different filter, search or campaign."
            action={
              filtersActive ? (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setFilter("ALL");
                    setQuery("");
                    setCampaignId("ALL");
                    setPage(1);
                  }}
                >
                  Clear filters
                </Button>
              ) : undefined
            }
          />
        ) : (
          <>
            <div className="hidden overflow-x-auto xl:block">
              <table className="w-full text-sm">
                <caption className="sr-only">Transactions, newest first. Select one to see its details.</caption>
                <thead>
                  <tr className="border-b border-line bg-canvas text-left text-xs text-muted">
                    <th scope="col" className="px-6 py-2.5 font-medium">Reference</th>
                    <th scope="col" className="px-3 py-2.5 font-medium">Customer</th>
                    <th scope="col" className="px-3 py-2.5 font-medium">Type</th>
                    <th scope="col" className="hidden px-3 py-2.5 font-medium xl:table-cell">Campaign</th>
                    <th scope="col" className="px-3 py-2.5 text-right font-medium">Points</th>
                    <th scope="col" className="px-3 py-2.5 font-medium">Date</th>
                    <th scope="col" className="px-3 py-2.5 font-medium">Status</th>
                    <th scope="col" className="w-10 px-6 py-2.5">
                      <span className="sr-only">Details</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((e) => (
                    <tr key={e.id} className="border-b border-line transition-colors last:border-0 hover:bg-canvas/70">
                      <td className="px-6 py-3">
                        <button
                          type="button"
                          onClick={() => setOpen(e.id)}
                          className="font-mono text-[13px] font-medium text-teal-700 hover:underline"
                          aria-label={`Details for ${transactionReference(e.id)}`}
                        >
                          {transactionReference(e.id)}
                        </button>
                      </td>
                      <td className="px-3 py-3">
                        <Link href={ROUTES.customer(e.customerId)} className="group flex items-center gap-2.5">
                          <CustomerAvatar id={e.customerId} name={e.customerDisplayName} className="size-8" />
                          <span className="font-medium text-ink group-hover:text-teal-700 group-hover:underline">{e.customerDisplayName}</span>
                        </Link>
                      </td>
                      <td className="px-3 py-3 text-ink-soft">{TYPE_LABEL[e.type]}</td>
                      <td className="hidden px-3 py-3 text-ink-soft xl:table-cell">{campaignNames.get(e.campaignId) ?? "Campaign"}</td>
                      <td className="px-3 py-3 text-right">
                        <PointsDelta delta={e.pointsDelta} />
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-muted">
                        <time dateTime={e.createdAt} title={formatRelative(e.createdAt, now)}>
                          {formatDateTime(e.createdAt)}
                        </time>
                      </td>
                      <td className="px-3 py-3">
                        <ChainStatusBadge status={e.chainTx.status} compact />
                      </td>
                      <td className="px-6 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => setOpen(e.id)}
                          aria-label={`Open ${transactionReference(e.id)}`}
                          className="inline-flex size-8 items-center justify-center rounded-lg text-faint hover:bg-forest-50 hover:text-forest-800"
                        >
                          <ChevronRight className="size-4" aria-hidden="true" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="divide-y divide-line xl:hidden" aria-label="Transactions">
              {rows.map((e) => (
                <li key={e.id}>
                  <button
                    type="button"
                    onClick={() => setOpen(e.id)}
                    className="flex w-full items-start gap-3 px-5 py-3.5 text-left hover:bg-subtle"
                  >
                    <CustomerAvatar id={e.customerId} name={e.customerDisplayName} className="mt-0.5" />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline justify-between gap-3">
                        <span className="truncate text-sm font-medium text-ink">{e.customerDisplayName}</span>
                        <PointsDelta delta={e.pointsDelta} />
                      </span>
                      <span className="block text-[13px] text-muted">
                        {TYPE_LABEL[e.type]} · <span className="font-mono">{transactionReference(e.id)}</span>
                      </span>
                      <span className="block text-[13px] text-muted">{formatDateTime(e.createdAt)}</span>
                      <span className="mt-1.5 block">
                        <ChainStatusBadge status={e.chainTx.status} compact />
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            <div className="border-t border-line">
              <Pagination page={current} pageSize={PAGE_SIZE} total={filtered.length} onPageChange={setPage} noun="transactions" />
            </div>
          </>
        )}
      </section>
      <TransactionSheet event={open} data={data} onClose={() => setOpen(null)} />
    </>
  );
}

function TransactionSheet({ event, data, onClose }: { event: LoyaltyEvent | null; data: TransactionsData; onClose: () => void }) {
  const { user, ownerName } = useSession();
  if (!event) return null;
  const campaign = data.campaigns.find((c) => c.id === event.campaignId);
  const tx = event.chainTx;
  const staff =
    event.actorUserId === "system"
      ? "Customer joined online"
      : event.actorUserId === user?.id
        ? `${ownerName ?? "You"} (owner)`
        : "Staff member";
  const rows: Array<[string, React.ReactNode]> = [
    ["Reference", <span key="r" className="font-mono">{transactionReference(event.id)}</span>],
    ["Type", activityLabel(event)],
    ["Points", <PointsDelta key="p" delta={event.pointsDelta} />],
    [
      "Customer",
      <Link key="c" href={ROUTES.customer(event.customerId)} className="font-medium text-teal-700 hover:underline">
        {event.customerDisplayName}
      </Link>,
    ],
    [
      "Campaign",
      campaign ? (
        <Link key="cmp" href={ROUTES.campaign(campaign.id)} className="font-medium text-teal-700 hover:underline">
          {campaign.name}
        </Link>
      ) : (
        "Campaign"
      ),
    ],
    ["Date", formatDateTime(event.createdAt)],
    ["Recorded by", staff],
    ["Receipt reference", event.purchaseReference ?? "None"],
    ["Loyalty event ID", <span key="id" className="break-all font-mono text-xs">{event.id}</span>],
  ];
  const chainRows: Array<[string, React.ReactNode]> = [
    ["Status", <ChainStatusBadge key="s" status={tx.status} />],
    ["Network", tx.network === "mainnet" ? "Cardano mainnet" : `Cardano ${tx.network} (test network)`],
    ["Submitted", tx.submittedAt ? formatDateTime(tx.submittedAt) : "Not yet (queued for the next batch)"],
    ["Confirmed", tx.confirmedAt ? formatDateTime(tx.confirmedAt) : tx.status === "PENDING" ? "Waiting for batch confirmation" : "Not yet"],
    ["Transaction hash", tx.txHash ? <span key="h" className="break-all font-mono text-xs">{tx.txHash}</span> : "No transaction hash yet"],
  ];
  if (tx.errorCode) chainRows.push(["Error", tx.errorCode]);

  return (
    <Sheet open onClose={onClose} label="Transaction details" side="right" className="w-[min(28rem,92vw)]">
      <div className="flex h-full flex-col overflow-y-auto">
        <div className="border-b border-line px-5 py-4 pr-14 sm:px-6">
          <p className="text-xs font-medium uppercase tracking-wide text-muted">Transaction</p>
          <h2 className="mt-0.5 text-lg font-semibold text-ink">
            {activityLabel(event)} · {formatNumber(Math.abs(event.pointsDelta))} points
          </h2>
        </div>
        <dl className="divide-y divide-line">
          {rows.map(([label, value]) => (
            <div key={label} className="grid grid-cols-[9rem_1fr] gap-3 px-5 py-3 text-sm sm:px-6">
              <dt className="text-muted">{label}</dt>
              <dd className="min-w-0 text-ink">{value}</dd>
            </div>
          ))}
        </dl>
        <section aria-labelledby="chain-heading" className="mt-2 border-t border-line">
          <h3 id="chain-heading" className="px-5 pt-4 text-sm font-semibold text-ink sm:px-6">
            Cardano record
          </h3>
          <dl className="divide-y divide-line">
            {chainRows.map(([label, value]) => (
              <div key={label} className="grid grid-cols-[9rem_1fr] gap-3 px-5 py-3 text-sm sm:px-6">
                <dt className="text-muted">{label}</dt>
                <dd className="min-w-0 text-ink">{value}</dd>
              </div>
            ))}
          </dl>
          <div className="space-y-3 px-5 pb-6 pt-2 sm:px-6">
            {tx.explorerUrl ? (
              <a
                href={tx.explorerUrl}
                target="_blank"
                rel="noreferrer"
                className={buttonVariants({ variant: "secondary", size: "sm" })}
              >
                <ExternalLink aria-hidden="true" />
                View on Cardano explorer
              </a>
            ) : null}
            <p className="rounded-lg bg-canvas px-3 py-2.5 text-[13px] text-muted">
              {tx.status === "FAILED"
                ? "The Cardano record failed, so these points were not credited to the customer."
                : env.apiMode === "mock"
                  ? "Demo data: this Cardano status is simulated. An explorer link appears only when a real transaction hash exists."
                  : "An explorer link appears once the batch holding this record has been sent."}{" "}
              Customer names and contact details are never written on-chain.
            </p>
          </div>
        </section>
      </div>
    </Sheet>
  );
}
