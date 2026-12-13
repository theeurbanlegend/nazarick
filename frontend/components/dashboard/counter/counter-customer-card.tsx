import Link from "next/link";
import { Hourglass, Phone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ROUTES } from "@/lib/constants";
import { formatNumber, formatPhoneKe } from "@/lib/format";
import type { CustomerView } from "@/lib/loyalty-derive";
import { CustomerAvatar } from "../overview/customer-avatar";

/** The selected customer at the counter: who they are and their balance. */
export function CounterCustomerCard({ view, onChange }: { view: CustomerView; onChange?: () => void }) {
  const { customer } = view;
  return (
    <section aria-label="Selected customer" className="rounded-xl border border-line bg-surface p-5 shadow-card sm:p-6">
      <div className="flex flex-wrap items-start gap-4">
        <CustomerAvatar id={customer.id} name={customer.name} className="size-12 text-sm" />
        <div className="min-w-0 flex-1">
          <Link href={ROUTES.customer(customer.id)} className="text-lg font-semibold text-ink hover:text-teal-700 hover:underline">
            {customer.name}
          </Link>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-muted">
            {customer.phone ? (
              <span className="inline-flex items-center gap-1">
                <Phone className="size-3.5 text-faint" aria-hidden="true" />
                {formatPhoneKe(customer.phone)}
              </span>
            ) : null}
            <span>
              Card <span className="font-mono text-ink-soft">{customer.customerCode}</span>
            </span>
            <span>{formatNumber(view.visits)} visits</span>
          </p>
        </div>
        <div className="text-right">
          <p className="text-xs font-medium uppercase tracking-wide text-muted">Balance</p>
          <p className="text-3xl font-semibold leading-tight tracking-[-0.03em] text-ink tabular-nums">
            {formatNumber(view.balance)}
            <span className="ml-1 text-sm font-medium text-muted">pts</span>
          </p>
        </div>
      </div>
      {view.pending > 0 ? (
        <p className="mt-3 flex items-center gap-1.5 rounded-lg bg-warning-50 px-3 py-2 text-[13px] text-warning-700">
          <Hourglass className="size-3.5 shrink-0" aria-hidden="true" />
          {formatNumber(view.pending)} of these points are still confirming on Cardano. {formatNumber(view.spendable)} can be spent now.
        </p>
      ) : null}
      {onChange ? (
        <div className="mt-4 flex justify-end">
          <Button variant="ghost" size="sm" onClick={onChange}>
            Change customer
          </Button>
        </div>
      ) : null}
    </section>
  );
}
