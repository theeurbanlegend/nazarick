"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, CheckCircle2, CirclePlus, Megaphone, ReceiptText, Sparkles } from "lucide-react";
import { toast } from "sonner";
import type { EarnResponse } from "@/api/loyalty-model";
import { ApiError } from "@/api/types";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";
import { ChainStatusBadge } from "@/components/ui/chain-status-badge";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { ProgressBar } from "@/components/ui/progress-bar";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { authErrorMessage } from "@/lib/auth-errors";
import { ROUTES } from "@/lib/constants";
import { formatKes, formatNumber } from "@/lib/format";
import type { CustomerView } from "@/lib/loyalty-derive";
import { calculateEarn, cardProgress } from "@/lib/loyalty-rules";
import {
  earnPoints,
  fetchCounterCustomer,
  membershipIdForCustomer,
  type CounterCustomer,
} from "@/lib/loyalty-service";
import { newIdempotencyKey, useMerchant } from "@/lib/use-merchant";
import { useResource } from "@/lib/use-resource";
import { ruleLines } from "../campaigns/campaign-meta";
import { CounterCustomerCard } from "../counter/counter-customer-card";
import { CustomerPicker } from "../counter/customer-picker";
import { useCustomerParam } from "../counter/use-customer-param";

interface Success {
  response: EarnResponse;
  customer: CustomerView;
  campaignName: string;
  rewardName: string;
  before: number;
}

export function EarnScreen() {
  const [customerId, setCustomerId] = useCustomerParam();
  const [success, setSuccess] = useState<Success | null>(null);

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader
        title="Record a visit"
        description="Award points for a qualifying visit or purchase. Points are worked out from the campaign rules."
      />
      {success ? (
        <EarnSuccess
          success={success}
          onAnother={() => {
            setSuccess(null);
            setCustomerId(null);
          }}
        />
      ) : customerId ? (
        <EarnForCustomer
          key={customerId}
          customerId={customerId}
          onChangeCustomer={() => setCustomerId(null)}
          onDone={setSuccess}
        />
      ) : (
        <CustomerPicker onSelect={setCustomerId} autoFocus />
      )}
    </div>
  );
}

function EarnSkeleton() {
  return (
    <div className="space-y-6" role="status" aria-label="Loading customer">
      <Skeleton className="h-36 w-full rounded-xl" />
      <Skeleton className="h-72 w-full rounded-xl" />
    </div>
  );
}

function EarnForCustomer({
  customerId,
  onChangeCustomer,
  onDone,
}: {
  customerId: string;
  onChangeCustomer: () => void;
  onDone: (s: Success) => void;
}) {
  const merchant = useMerchant();
  const loader = useMemo(
    () => (merchant ? () => fetchCounterCustomer(merchant, customerId) : null),
    [merchant, customerId],
  );
  const { state, retry, retrying } = useResource(loader);

  if (state.status === "loading") return <EarnSkeleton />;
  if (state.status === "error") {
    return state.notFound ? (
      <section className="rounded-xl border border-line bg-surface shadow-card">
        <EmptyState
          Icon={ReceiptText}
          title="Customer not found"
          description="This customer isn't in any of your campaigns. Search again, or ask them to scan your campaign QR code to join."
          action={
            <Button variant="secondary" onClick={onChangeCustomer}>
              Search again
            </Button>
          }
        />
      </section>
    ) : (
      <ErrorState title="We couldn't load this customer" message={state.message} onRetry={() => void retry()} retrying={retrying} />
    );
  }
  return <EarnForm data={state.data} onChangeCustomer={onChangeCustomer} onDone={onDone} />;
}

function EarnForm({
  data,
  onChangeCustomer,
  onDone,
}: {
  data: CounterCustomer;
  onChangeCustomer: () => void;
  onDone: (s: Success) => void;
}) {
  const merchant = useMerchant();
  const { view } = data;
  const active = data.campaigns.filter((c) => c.lifecycle === "ACTIVE");
  // Default to the active campaign the customer last used, else the newest active one.
  const defaultCampaign =
    view.memberships.find((m) => m.campaign.lifecycle === "ACTIVE")?.campaign.id ?? active[0]?.id ?? "";
  const [campaignId, setCampaignId] = useState(defaultCampaign);
  const [amount, setAmount] = useState("");
  const [reference, setReference] = useState("");
  const [showErrors, setShowErrors] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // One key per draft: a retry after a network error can't award points twice.
  const keyRef = useRef<string | null>(null);
  const draft = (fn: () => void) => {
    keyRef.current = null;
    setError(null);
    fn();
  };

  if (active.length === 0) {
    return (
      <div className="space-y-6">
        <CounterCustomerCard view={view} onChange={onChangeCustomer} />
        <section className="rounded-xl border border-line bg-surface shadow-card">
          <EmptyState
            Icon={Megaphone}
            title="No active campaign"
            description="Points can only be awarded in an active campaign. Resume a paused campaign or create a new one."
            action={
              <Link href={ROUTES.campaigns} className={buttonVariants({ variant: "primary" })}>
                Go to campaigns
              </Link>
            }
          />
        </section>
      </div>
    );
  }

  const campaign = active.find((c) => c.id === campaignId) ?? active[0];
  const membership = view.memberships.find((m) => m.campaign.id === campaign.id);
  const parsedAmount = /^\d+$/.test(amount.trim()) ? Number(amount.trim()) : null;
  const calc = calculateEarn(campaign.rules, parsedAmount);
  const isNewMember = !membership;
  const bonus = isNewMember ? (campaign.rules.welcomeBonus ?? 0) : 0;
  const before = membership?.balance ?? 0;
  const after = before + calc.points + bonus;
  const referenceError = reference.trim().length > 64 ? "Keep the reference under 64 characters." : null;
  const amountError = showErrors && calc.needsAmount ? calc.error : null;

  async function submit() {
    setShowErrors(true);
    if (calc.error || referenceError || !merchant || submitting) {
      document.getElementById(calc.error && calc.needsAmount ? "earn-amount" : "earn-reference")?.focus();
      return;
    }
    keyRef.current ??= newIdempotencyKey();
    setSubmitting(true);
    setError(null);
    try {
      const response = await earnPoints(
        merchant,
        {
          membershipId: membershipIdForCustomer(merchant, campaign.id, view.customer.id),
          purchaseAmountKes: calc.needsAmount && parsedAmount !== null ? parsedAmount : undefined,
          purchaseReference: reference.trim() || null,
        },
        keyRef.current,
      );
      toast.success(`${formatNumber(response.event.pointsDelta)} points awarded`, {
        description: `${view.customer.name} now has ${formatNumber(response.membership.balance.total)} points in ${campaign.name}.`,
      });
      onDone({ response, customer: view, campaignName: campaign.name, rewardName: campaign.reward.name, before });
    } catch (e) {
      setError(authErrorMessage(e));
      // A business-rule failure won't change on retry: start a new draft.
      if (e instanceof ApiError && e.status >= 400 && e.status < 500) keyRef.current = null;
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6 animate-fade-up">
      <CounterCustomerCard view={view} onChange={submitting ? undefined : onChangeCustomer} />

      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
        className="rounded-xl border border-line bg-surface shadow-card"
        aria-labelledby="earn-form-heading"
      >
        <div className="space-y-5 p-5 sm:p-6">
          <h2 id="earn-form-heading" className="text-base font-semibold text-ink">
            Visit details
          </h2>

          <Field id="earn-campaign" label="Campaign">
            {(control) => (
              <Select {...control} value={campaign.id} onChange={(e) => draft(() => setCampaignId(e.target.value))} disabled={submitting}>
                {active.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            )}
          </Field>

          <div className="rounded-lg border border-line bg-canvas px-4 py-3">
            <p className="text-xs font-medium uppercase tracking-wide text-muted">Earning rules</p>
            <ul className="mt-1.5 space-y-1 text-sm text-ink-soft">
              {ruleLines(campaign.rules).map((line) => (
                <li key={line} className="flex gap-2">
                  <span aria-hidden="true" className="mt-2 size-1.5 shrink-0 rounded-full bg-teal-600" />
                  {line}
                </li>
              ))}
              <li className="flex gap-2">
                <span aria-hidden="true" className="mt-2 size-1.5 shrink-0 rounded-full bg-teal-600" />
                {campaign.reward.name} at {formatNumber(campaign.rewardThreshold)} points
              </li>
            </ul>
          </div>

          {calc.needsAmount ? (
            <Field
              id="earn-amount"
              label="Purchase amount (KSh)"
              hint={campaign.rules.minPurchaseKes ? `Minimum ${formatKes(campaign.rules.minPurchaseKes)} to qualify.` : undefined}
              error={amountError}
            >
              {(control) => (
                <Input
                  {...control}
                  inputMode="numeric"
                  autoComplete="off"
                  placeholder="e.g. 500"
                  value={amount}
                  disabled={submitting}
                  onChange={(e) => draft(() => setAmount(e.target.value.replace(/[^\d]/g, "").slice(0, 7)))}
                />
              )}
            </Field>
          ) : null}

          <Field
            id="earn-reference"
            label="Receipt or M-Pesa reference"
            optional
            hint="Helps you find this visit later. Kept off the blockchain."
            error={showErrors ? referenceError : null}
          >
            {(control) => (
              <Input
                {...control}
                autoComplete="off"
                placeholder="e.g. SLK4H7Q2PX"
                value={reference}
                disabled={submitting}
                onChange={(e) => draft(() => setReference(e.target.value))}
              />
            )}
          </Field>
        </div>

        <div className="border-t border-line bg-canvas/60 p-5 sm:p-6">
          <h3 className="text-sm font-semibold text-ink">Summary</h3>
          <dl className="mt-3 grid gap-2 text-sm">
            <div className="flex justify-between gap-4">
              <dt className="text-muted">Customer</dt>
              <dd className="font-medium text-ink">{view.customer.name}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-muted">Campaign</dt>
              <dd className="text-right font-medium text-ink">{campaign.name}</dd>
            </div>
            {calc.breakdown.map((line) => (
              <div key={line} className="flex justify-between gap-4">
                <dt className="text-muted">Earned</dt>
                <dd className="text-right text-ink-soft">{line}</dd>
              </div>
            ))}
            {bonus > 0 ? (
              <div className="flex justify-between gap-4">
                <dt className="text-muted">Welcome bonus</dt>
                <dd className="text-right text-ink-soft">{formatNumber(bonus)} points (joins {campaign.name})</dd>
              </div>
            ) : null}
            <div className="mt-1 flex items-baseline justify-between gap-4 border-t border-line pt-3">
              <dt className="font-medium text-ink">Points to award</dt>
              <dd className="text-2xl font-semibold tabular-nums text-forest-800" aria-live="polite">
                {calc.error ? "—" : `+${formatNumber(calc.points + bonus)}`}
              </dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-muted">Balance in this campaign</dt>
              <dd className="tabular-nums text-ink-soft">
                {formatNumber(before)} → <span className="font-semibold text-ink">{formatNumber(calc.error ? before : after)}</span>
              </dd>
            </div>
          </dl>

          {calc.error && !calc.needsAmount ? (
            <Alert tone="warning" className="mt-4">
              {calc.error}
            </Alert>
          ) : null}
          {error ? (
            <Alert tone="danger" title="Points weren't awarded" className="mt-4">
              {error}
            </Alert>
          ) : null}

          <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="secondary" onClick={onChangeCustomer} disabled={submitting}>
              Cancel
            </Button>
            <Button type="submit" size="lg" loading={submitting} loadingText="Recording…" disabled={submitting}>
              <CirclePlus aria-hidden="true" />
              Confirm and award {calc.error ? "points" : `${formatNumber(calc.points + bonus)} points`}
            </Button>
          </div>
        </div>
      </form>
    </div>
  );
}

function EarnSuccess({ success, onAnother }: { success: Success; onAnother: () => void }) {
  const { response, customer, campaignName, rewardName, before } = success;
  const { event, membership } = response;
  const { progress, balance } = membership;
  const card = cardProgress(balance.total, balance.spendable, progress.threshold);
  const previous = cardProgress(before, before, progress.threshold);
  return (
    <section
      aria-labelledby="earn-success-heading"
      className="rounded-xl border border-line bg-surface p-6 shadow-card animate-fade-up sm:p-8"
    >
      <div className="flex flex-col items-center text-center">
        <span className="flex size-14 items-center justify-center rounded-full bg-success-50 text-success-700">
          <CheckCircle2 className="size-7" aria-hidden="true" />
        </span>
        <h2 id="earn-success-heading" className="mt-4 text-xl font-semibold tracking-[-0.02em] text-ink">
          +{formatNumber(balance.total - before)} points for {customer.customer.name}
        </h2>
        <p className="mt-1 text-sm text-muted">{campaignName}</p>
        <p className="mt-6 text-sm text-muted">New balance</p>
        <p className="text-5xl font-semibold tracking-[-0.04em] text-ink tabular-nums">
          {formatNumber(balance.total)}
          <span className="ml-1.5 text-base font-medium text-muted">pts</span>
        </p>
        <p className="mt-1 text-sm text-muted">
          was {formatNumber(before)} · {formatNumber(customer.visits + 1)} visits in total
        </p>
      </div>

      <div className="mx-auto mt-6 max-w-md space-y-2">
        <ProgressBar
          value={card.current}
          previous={previous.current}
          max={card.threshold}
          tone="teal"
          size="lg"
          label={`Progress towards ${rewardName}`}
        />
        <p className="flex items-center justify-center gap-1.5 text-sm text-ink-soft">
          <Sparkles className="size-4 text-teal-600" aria-hidden="true" />
          {card.ready ? (
            <>
              <span className="font-semibold text-forest-800">{rewardName}</span> is ready to redeem
            </>
          ) : card.unlocking ? (
            <>
              {rewardName} unlocks as soon as the latest points confirm
            </>
          ) : (
            <>
              {formatNumber(card.toGo)} more points to {rewardName}
            </>
          )}
        </p>
      </div>

      <div className="mx-auto mt-6 max-w-md rounded-lg border border-line bg-canvas px-4 py-3 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-muted">Cardano record</span>
          <ChainStatusBadge status={event.chainTx.status} />
        </div>
        <p className="mt-2 text-[13px] text-muted">
          {balance.pending > 0
            ? `${formatNumber(balance.pending)} points can be spent once they're confirmed. `
            : ""}
          These points will be recorded on Cardano in the next batch. No transaction hash is shown until the batch is sent.
        </p>
      </div>

      <div className="mt-6 flex flex-col-reverse justify-center gap-2 sm:flex-row">
        <Link href={ROUTES.customer(customer.customer.id)} className={buttonVariants({ variant: "secondary" })}>
          <ArrowLeft aria-hidden="true" />
          View customer
        </Link>
        <Link href={ROUTES.transaction(event.id)} className={buttonVariants({ variant: "secondary" })}>
          <ReceiptText aria-hidden="true" />
          View transaction
        </Link>
        <Button onClick={onAnother}>
          <CirclePlus aria-hidden="true" />
          Record another visit
        </Button>
      </div>
    </section>
  );
}
