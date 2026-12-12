"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, CheckCircle2, Gift, Hourglass, PauseCircle, ReceiptText, TicketCheck } from "lucide-react";
import { toast } from "sonner";
import type { RedeemResponse } from "@/api/loyalty-model";
import { ApiError } from "@/api/types";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";
import { ChainStatusBadge } from "@/components/ui/chain-status-badge";
import { Dialog } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { PageHeader } from "@/components/ui/page-header";
import { ProgressBar } from "@/components/ui/progress-bar";
import { Skeleton } from "@/components/ui/skeleton";
import { authErrorMessage } from "@/lib/auth-errors";
import { ROUTES } from "@/lib/constants";
import { formatNumber } from "@/lib/format";
import type { CustomerView, MembershipView } from "@/lib/loyalty-derive";
import { fetchCounterCustomer, redeemReward } from "@/lib/loyalty-service";
import { newIdempotencyKey, useMerchant } from "@/lib/use-merchant";
import { useResource } from "@/lib/use-resource";
import { CounterCustomerCard } from "../counter/counter-customer-card";
import { CustomerPicker } from "../counter/customer-picker";
import { useCustomerParam } from "../counter/use-customer-param";

type RewardState = "READY" | "CONFIRMING" | "SHORT" | "PAUSED" | "ENDED";

function rewardState(m: MembershipView): RewardState {
  if (m.campaign.lifecycle === "PAUSED") return "PAUSED";
  if (m.campaign.lifecycle === "COMPLETED") return "ENDED";
  if (m.spendable >= m.campaign.rewardThreshold) return "READY";
  if (m.balance >= m.campaign.rewardThreshold) return "CONFIRMING";
  return "SHORT";
}

interface Success {
  response: RedeemResponse;
  customer: CustomerView;
  membership: MembershipView;
}

export function RedeemScreen() {
  const [customerId, setCustomerId] = useCustomerParam();
  const [success, setSuccess] = useState<Success | null>(null);
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader
        title="Redeem a reward"
        description="Check what a customer can redeem, then hand over the reward. Points are deducted immediately."
      />
      {success ? (
        <RedeemSuccess
          success={success}
          onAnother={() => {
            setSuccess(null);
            setCustomerId(null);
          }}
        />
      ) : customerId ? (
        <RedeemForCustomer key={customerId} customerId={customerId} onChangeCustomer={() => setCustomerId(null)} onDone={setSuccess} />
      ) : (
        <CustomerPicker onSelect={setCustomerId} autoFocus />
      )}
    </div>
  );
}

function RedeemForCustomer({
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
  const { state, retry, retrying, refresh } = useResource(loader);
  const [selected, setSelected] = useState<MembershipView | null>(null);

  if (state.status === "loading") {
    return (
      <div className="space-y-6" role="status" aria-label="Loading customer">
        <Skeleton className="h-36 w-full rounded-xl" />
        <Skeleton className="h-48 w-full rounded-xl" />
      </div>
    );
  }
  if (state.status === "error") {
    return state.notFound ? (
      <section className="rounded-xl border border-line bg-surface shadow-card">
        <EmptyState
          Icon={ReceiptText}
          title="Customer not found"
          description="This customer isn't in any of your campaigns. Search again."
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

  const { view } = state.data;
  const memberships = [...view.memberships].sort((a, b) => {
    const order: Record<RewardState, number> = { READY: 0, CONFIRMING: 1, SHORT: 2, PAUSED: 3, ENDED: 4 };
    return order[rewardState(a)] - order[rewardState(b)];
  });

  return (
    <div className="space-y-6 animate-fade-up">
      <CounterCustomerCard view={view} onChange={onChangeCustomer} />
      <section aria-labelledby="rewards-heading" className="rounded-xl border border-line bg-surface shadow-card">
        <div className="px-5 pb-1 pt-5 sm:px-6">
          <h2 id="rewards-heading" className="text-base font-semibold text-ink">
            Rewards
          </h2>
          <p className="mt-0.5 text-[13px] text-muted">One reward per campaign this customer belongs to.</p>
        </div>
        <ul className="divide-y divide-line">
          {memberships.map((m) => (
            <RewardOption key={m.membershipId} m={m} onRedeem={() => setSelected(m)} />
          ))}
        </ul>
      </section>
      <RedeemDialog
        customer={view}
        membership={selected}
        onClose={() => {
          setSelected(null);
          void refresh();
        }}
        onDone={(response) => {
          if (selected) onDone({ response, customer: view, membership: selected });
        }}
      />
    </div>
  );
}

function RewardOption({ m, onRedeem }: { m: MembershipView; onRedeem: () => void }) {
  const state = rewardState(m);
  const threshold = m.campaign.rewardThreshold;
  const current = Math.min(m.balance, threshold);
  return (
    <li className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:px-6">
      <span className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-lime-100 text-forest-800">
        {m.campaign.reward.imageDataUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- local data URL
          <img src={m.campaign.reward.imageDataUrl} alt="" className="size-full object-cover" />
        ) : (
          <Gift className="size-5" aria-hidden="true" />
        )}
      </span>
      <div className="min-w-0 flex-1 space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <p className="font-semibold text-ink">{m.campaign.reward.name}</p>
          {state === "READY" ? <Badge tone="success">Ready to redeem</Badge> : null}
          {state === "CONFIRMING" ? (
            <Badge tone="warning">
              <Hourglass aria-hidden="true" />
              Points confirming
            </Badge>
          ) : null}
          {state === "PAUSED" ? <Badge tone="neutral">Campaign paused</Badge> : null}
          {state === "ENDED" ? <Badge tone="neutral">Campaign ended</Badge> : null}
        </div>
        <p className="text-[13px] text-muted">
          {m.campaign.name} · {formatNumber(threshold)} points · {formatNumber(m.balance)} points held
          {m.pending > 0 ? ` (${formatNumber(m.pending)} confirming)` : ""}
        </p>
        <ProgressBar
          value={current}
          max={threshold}
          tone={state === "READY" ? "lime" : "teal"}
          size="sm"
          label={`${current} of ${threshold} points towards ${m.campaign.reward.name}`}
        />
        <p className="text-[13px] text-ink-soft">
          {state === "READY" && `${formatNumber(m.spendable - threshold)} points left after redeeming.`}
          {state === "CONFIRMING" &&
            `${formatNumber(m.spendable)} points can be spent now. The rest are confirming on Cardano; redeeming sends them straight away.`}
          {state === "SHORT" && `Needs ${formatNumber(threshold - m.balance)} more points.`}
          {state === "PAUSED" && "Resume the campaign to redeem rewards."}
          {state === "ENDED" && "This campaign has ended, so its rewards can't be redeemed."}
        </p>
      </div>
      <Button
        onClick={onRedeem}
        variant={state === "READY" ? "accent" : "secondary"}
        disabled={state !== "READY" && state !== "CONFIRMING"}
        className="sm:self-center"
        aria-label={`Redeem ${m.campaign.reward.name} from ${m.campaign.name}`}
      >
        {state === "PAUSED" ? <PauseCircle aria-hidden="true" /> : <TicketCheck aria-hidden="true" />}
        Redeem
      </Button>
    </li>
  );
}

interface Confirming {
  retryAt: number;
  pending: number;
}

function RedeemDialog({
  customer,
  membership,
  onClose,
  onDone,
}: {
  customer: CustomerView;
  membership: MembershipView | null;
  onClose: () => void;
  onDone: (response: RedeemResponse) => void;
}) {
  const merchant = useMerchant();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<Confirming | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(0);
  // Same key for every click until the request succeeds or is refused, so a
  // double tap or a resend after a dropped connection redeems only once.
  const keyRef = useRef<string | null>(null);
  const doneRef = useRef(false);

  const reset = useCallback(() => {
    keyRef.current = null;
    doneRef.current = false;
    setSubmitting(false);
    setError(null);
    setConfirming(null);
  }, []);

  const close = () => {
    if (submitting) return;
    reset();
    onClose();
  };

  const submit = useCallback(async () => {
    if (!merchant || !membership || doneRef.current) return;
    keyRef.current ??= newIdempotencyKey();
    setSubmitting(true);
    setError(null);
    try {
      const response = await redeemReward(merchant, { membershipId: membership.membershipId }, keyRef.current);
      doneRef.current = true;
      toast.success(`${membership.campaign.reward.name} redeemed`, {
        description: `${formatNumber(-response.event.pointsDelta)} points deducted from ${customer.customer.name}.`,
      });
      setConfirming(null);
      onDone(response);
    } catch (e) {
      setSubmitting(false);
      if (e instanceof ApiError && e.status >= 400 && e.status < 500) keyRef.current = null;
      if (e instanceof ApiError && e.code === "POINTS_CONFIRMING") {
        const wait = Number(e.details?.retryAfterSeconds ?? 15);
        setConfirming({ retryAt: Date.now() + wait * 1000, pending: Number(e.details?.pending ?? 0) });
        setSecondsLeft(wait);
        return;
      }
      setConfirming(null);
      setError(authErrorMessage(e));
    }
  }, [merchant, membership, customer.customer.name, onDone]);

  // POINTS_CONFIRMING: count down, then try again with a new key (contract).
  useEffect(() => {
    if (!confirming) return;
    const timer = setInterval(() => {
      const left = Math.max(0, Math.ceil((confirming.retryAt - Date.now()) / 1000));
      setSecondsLeft(left);
      if (left === 0) {
        clearInterval(timer);
        setConfirming(null);
        void submit();
      }
    }, 500);
    return () => clearInterval(timer);
  }, [confirming, submit]);

  if (!membership) return null;
  const { campaign } = membership;
  const after = membership.balance - campaign.rewardThreshold;
  const busy = submitting || confirming !== null;

  return (
    <Dialog
      open
      onClose={close}
      dismissible={!submitting}
      title={`Redeem ${campaign.reward.name}?`}
      description={`For ${customer.customer.name} in ${campaign.name}. Hand over the reward once this is confirmed.`}
      footer={
        <>
          <Button variant="secondary" onClick={close} disabled={submitting}>
            Cancel
          </Button>
          <Button
            data-autofocus
            variant="primary"
            onClick={() => void submit()}
            loading={busy}
            loadingText={confirming ? `Waiting for Cardano… ${secondsLeft}s` : "Redeeming…"}
          >
            <TicketCheck aria-hidden="true" />
            Confirm redemption
          </Button>
        </>
      }
    >
      <dl className="grid gap-2 rounded-lg border border-line bg-canvas px-4 py-3 text-sm">
        <div className="flex justify-between gap-4">
          <dt className="text-muted">Reward</dt>
          <dd className="text-right font-medium text-ink">{campaign.reward.name}</dd>
        </div>
        {campaign.reward.description ? (
          <div className="flex justify-between gap-4">
            <dt className="text-muted">Details</dt>
            <dd className="text-right text-ink-soft">{campaign.reward.description}</dd>
          </div>
        ) : null}
        <div className="flex justify-between gap-4">
          <dt className="text-muted">Points deducted</dt>
          <dd className="font-semibold tabular-nums text-danger-700">−{formatNumber(campaign.rewardThreshold)}</dd>
        </div>
        <div className="flex justify-between gap-4 border-t border-line pt-2">
          <dt className="text-muted">Balance after</dt>
          <dd className="tabular-nums text-ink-soft">
            {formatNumber(membership.balance)} → <span className="font-semibold text-ink">{formatNumber(Math.max(after, 0))}</span>
          </dd>
        </div>
      </dl>
      {confirming ? (
        <Alert tone="warning" title="Points still confirming" className="mt-3">
          {formatNumber(confirming.pending)} of {customer.customer.name}&apos;s points are being confirmed on Cardano now. We&apos;ll
          try again automatically in {secondsLeft} seconds.
        </Alert>
      ) : null}
      {error ? (
        <Alert tone="danger" title="The reward wasn't redeemed" className="mt-3">
          {error}
        </Alert>
      ) : null}
    </Dialog>
  );
}

function RedeemSuccess({ success, onAnother }: { success: Success; onAnother: () => void }) {
  const { response, customer, membership } = success;
  const { event, membership: after } = response;
  return (
    <section
      aria-labelledby="redeem-success-heading"
      className="rounded-xl border border-line bg-surface p-6 shadow-card animate-fade-up sm:p-8"
    >
      <div className="flex flex-col items-center text-center">
        <span className="flex size-14 items-center justify-center rounded-full bg-success-50 text-success-700">
          <CheckCircle2 className="size-7" aria-hidden="true" />
        </span>
        <h2 id="redeem-success-heading" className="mt-4 text-xl font-semibold tracking-[-0.02em] text-ink">
          {membership.campaign.reward.name} redeemed
        </h2>
        <p className="mt-1 text-sm text-muted">
          for {customer.customer.name} · {membership.campaign.name}
        </p>
        <p className="mt-6 text-sm text-muted">Points deducted</p>
        <p className="text-4xl font-semibold tracking-[-0.04em] text-ink tabular-nums">
          {formatNumber(-event.pointsDelta)}
          <span className="ml-1.5 text-base font-medium text-muted">pts</span>
        </p>
        <p className="mt-2 text-sm text-ink-soft">
          Balance {formatNumber(membership.balance)} →{" "}
          <span className="font-semibold text-ink">{formatNumber(after.balance.total)} points</span>
        </p>
      </div>

      <div className="mx-auto mt-6 max-w-md rounded-lg border border-line bg-canvas px-4 py-3 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-muted">Cardano record</span>
          <ChainStatusBadge status={event.chainTx.status} />
        </div>
        <p className="mt-2 text-[13px] text-muted">
          Redemptions are sent straight away and never reversed. Demo mode: the Cardano record is simulated.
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
          <TicketCheck aria-hidden="true" />
          Redeem another reward
        </Button>
      </div>
    </section>
  );
}
