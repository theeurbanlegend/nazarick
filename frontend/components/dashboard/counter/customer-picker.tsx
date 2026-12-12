"use client";

import { useEffect, useState } from "react";
import { ChevronRight, SearchX, UserSearch } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { SearchInput } from "@/components/ui/search-input";
import { Spinner } from "@/components/ui/spinner";
import { authErrorMessage } from "@/lib/auth-errors";
import { formatNumber, formatPhoneKe } from "@/lib/format";
import type { CustomerView } from "@/lib/loyalty-derive";
import { searchCustomers } from "@/lib/loyalty-service";
import { useMerchant } from "@/lib/use-merchant";
import { CustomerAvatar } from "../overview/customer-avatar";

type SearchState =
  | { status: "idle" }
  | { status: "searching" }
  | { status: "done"; query: string; results: CustomerView[] }
  | { status: "error"; message: string };

const DEBOUNCE_MS = 250;

/** Step 1 at the counter: find a customer by name, phone or the code on their card. */
export function CustomerPicker({ onSelect, autoFocus }: { onSelect: (customerId: string) => void; autoFocus?: boolean }) {
  const merchant = useMerchant();
  const [query, setQuery] = useState("");
  const [state, setState] = useState<SearchState>({ status: "idle" });

  useEffect(() => {
    const q = query.trim();
    if (!merchant || q.length < 2) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- reset when the query is too short to search
      setState({ status: "idle" });
      return;
    }
    let cancelled = false;
    setState({ status: "searching" });
    const timer = setTimeout(() => {
      searchCustomers(merchant, q).then(
        (results) => !cancelled && setState({ status: "done", query: q, results }),
        (error) => !cancelled && setState({ status: "error", message: authErrorMessage(error) }),
      );
    }, DEBOUNCE_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [merchant, query]);

  return (
    <section aria-labelledby="find-customer-heading" className="rounded-xl border border-line bg-surface shadow-card">
      <div className="space-y-3 p-5 sm:p-6">
        <div>
          <h2 id="find-customer-heading" className="text-base font-semibold text-ink">
            Find the customer
          </h2>
          <p className="mt-0.5 text-[13px] text-muted">Search by name or phone number, or type the code on their loyalty card (like JP-BM6M).</p>
        </div>
        <SearchInput
          label="Search customers"
          placeholder="Name, phone or customer code"
          value={query}
          onValueChange={setQuery}
          autoFocus={autoFocus}
          onKeyDown={(e) => {
            if (e.key === "Enter" && state.status === "done" && state.results.length === 1) {
              e.preventDefault();
              onSelect(state.results[0].customer.id);
            }
          }}
        />
      </div>

      <div aria-live="polite" className="border-t border-line">
        {state.status === "idle" ? (
          <p className="flex items-center gap-2 px-5 py-4 text-[13px] text-muted sm:px-6">
            <UserSearch className="size-4 text-faint" aria-hidden="true" />
            Type at least two characters to search.
          </p>
        ) : null}
        {state.status === "searching" ? (
          <p className="flex items-center gap-2 px-5 py-4 text-[13px] text-muted sm:px-6">
            <Spinner className="size-4" />
            Searching…
          </p>
        ) : null}
        {state.status === "error" ? (
          <p role="alert" className="px-5 py-4 text-[13px] text-danger-700 sm:px-6">
            {state.message}
          </p>
        ) : null}
        {state.status === "done" && state.results.length === 0 ? (
          <p className="flex items-center gap-2 px-5 py-4 text-[13px] text-muted sm:px-6">
            <SearchX className="size-4 text-faint" aria-hidden="true" />
            No customer matches “{state.query}”. Check the spelling, or ask for the code on their card.
          </p>
        ) : null}
        {state.status === "done" && state.results.length > 0 ? (
          <ul aria-label="Matching customers" className="divide-y divide-line">
            {state.results.map((v) => (
              <li key={v.customer.id}>
                <button
                  type="button"
                  onClick={() => onSelect(v.customer.id)}
                  className="flex w-full items-center gap-3 px-5 py-3 text-left transition-colors hover:bg-subtle focus-visible:bg-subtle focus-visible:outline-none sm:px-6"
                >
                  <CustomerAvatar id={v.customer.id} name={v.customer.name} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-ink">{v.customer.name}</span>
                    <span className="block truncate text-[13px] text-muted">
                      {v.customer.phone ? formatPhoneKe(v.customer.phone) : (v.customer.email ?? "No contact")} ·{" "}
                      <span className="font-mono">{v.customer.customerCode}</span>
                    </span>
                  </span>
                  {v.memberships.some((m) => m.progress.rewardsAvailable > 0) ? (
                    <Badge tone="accent" className="hidden sm:inline-flex">
                      Reward ready
                    </Badge>
                  ) : null}
                  <span className="shrink-0 text-sm font-semibold tabular-nums text-ink">
                    {formatNumber(v.balance)}
                    <span className="ml-0.5 text-xs font-normal text-muted">pts</span>
                  </span>
                  <ChevronRight className="size-4 shrink-0 text-faint" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </section>
  );
}
