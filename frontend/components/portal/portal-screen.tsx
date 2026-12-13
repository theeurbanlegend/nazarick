"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, usePathname, useRouter, useSearchParams } from "next/navigation";
import { Gift, Hourglass, RefreshCw, SearchX, ShieldCheck, Sparkles } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import type { LoyaltyEvent } from "@/api/types";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { authErrorMessage } from "@/lib/auth-errors";
import { mockCustomerToken } from "@/api/mock-loyalty";
import { ROUTES, STORAGE_KEYS } from "@/lib/constants";
import { setCustomerToken } from "@/lib/customer-session";
import { env } from "@/lib/env";
import { formatNumber } from "@/lib/format";
import { cardProgress } from "@/lib/loyalty-rules";
import { fetchPortal, fetchPublicCampaign, type PortalData } from "@/lib/loyalty-service";
import { useResource } from "@/lib/use-resource";
import { ruleLines } from "../dashboard/campaigns/campaign-meta";
import { BusinessHeader } from "./business-header";
import { PortalSkeleton } from "./portal-skeleton";

const REFRESH_MS = 15_000;

const savedCodeKey = (campaignId: string) => `${STORAGE_KEYS.portalCode}.${campaignId}`;

/**
 * The customer's loyalty card for one campaign. No wallet, no sign-in: in
 * mock mode the card is found by its customer code (kept on this phone).
 * The backend will identify the customer with the token they get on joining
 * (GET /customer/me).
 */
export function PortalScreen() {
  const { campaignId: rawId } = useParams<{ campaignId: string }>();
  const campaignId = decodeURIComponent(rawId);
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const urlCode = params.get("code");
  const [savedCode, setSavedCode] = useState<string | null | undefined>(undefined);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read the remembered card once on this device
    setSavedCode(window.localStorage.getItem(savedCodeKey(campaignId)));
  }, [campaignId]);

  const code = urlCode ?? savedCode;

  const chooseCode = useCallback(
    (next: string | null) => {
      if (next) window.localStorage.setItem(savedCodeKey(campaignId), next);
      else window.localStorage.removeItem(savedCodeKey(campaignId));
      setSavedCode(next);
      router.replace(next ? `${pathname}?code=${encodeURIComponent(next)}` : pathname, { scroll: false });
    },
    [campaignId, pathname, router],
  );

  if (code === undefined) return <PortalSkeleton />;
  if (!code) return <FindCard campaignId={campaignId} onFound={chooseCode} />;
  return <Card key={code} campaignId={campaignId} code={code} onSwitch={() => chooseCode(null)} onRemember={chooseCode} />;
}

function Card({
  campaignId,
  code,
  onSwitch,
  onRemember,
}: {
  campaignId: string;
  code: string;
  onSwitch: () => void;
  onRemember: (code: string) => void;
}) {
  const loader = useMemo(() => () => fetchPortal(campaignId, code), [campaignId, code]);
  const { state, retry, retrying, refresh } = useResource(loader);

  // Keep the card current while it's open (e.g. after staff record a visit).
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, REFRESH_MS);
    return () => clearInterval(timer);
  }, [refresh]);

  const readyCode = state.status === "ready" ? state.data.customer.customerCode : null;
  useEffect(() => {
    if (readyCode && window.localStorage.getItem(savedCodeKey(campaignId)) !== readyCode) onRemember(readyCode);
    // Mock mode stands in for the X-Customer-Token the backend issues on join.
    if (readyCode && env.apiMode === "mock") setCustomerToken(mockCustomerToken(readyCode));
  }, [readyCode, campaignId, onRemember]);

  if (state.status === "loading") return <PortalSkeleton />;
  if (state.status === "error") {
    return state.notFound ? (
      <div className="rounded-2xl border border-line bg-surface shadow-card">
        <EmptyState
          Icon={SearchX}
          title="We couldn't find that card"
          description="Check the code on your card, or join the programme first."
          action={
            <Button variant="secondary" onClick={onSwitch}>
              Try another code
            </Button>
          }
        />
      </div>
    ) : (
      <ErrorState title="We couldn't load your card" message={state.message} onRetry={() => void retry()} retrying={retrying} />
    );
  }
  return <LoyaltyCard data={state.data} onSwitch={onSwitch} onRefresh={() => void refresh()} />;
}

function ProgressRing({ value, max, ready }: { value: number; max: number; ready: boolean }) {
  const r = 52;
  const c = 2 * Math.PI * r;
  const pct = Math.max(0, Math.min(1, value / max));
  return (
    <svg viewBox="0 0 120 120" className="size-32 -rotate-90" aria-hidden="true">
      <circle cx="60" cy="60" r={r} fill="none" stroke="currentColor" strokeWidth="10" className="text-white/12" />
      <circle
        cx="60"
        cy="60"
        r={r}
        fill="none"
        stroke="currentColor"
        strokeWidth="10"
        strokeLinecap="round"
        strokeDasharray={c}
        strokeDashoffset={c * (1 - pct)}
        className={ready ? "text-lime-300 transition-[stroke-dashoffset] duration-700" : "text-teal-200 transition-[stroke-dashoffset] duration-700"}
      />
    </svg>
  );
}

function eventLine(e: LoyaltyEvent, rewardName: string): string {
  if (e.type === "REDEEM") return `${rewardName} redeemed`;
  if (e.type === "ADJUSTMENT") return e.purchaseReference ?? "Bonus points";
  return "Visit";
}

function LoyaltyCard({ data, onSwitch, onRefresh }: { data: PortalData; onSwitch: () => void; onRefresh: () => void }) {
  const { campaign, customer, membership, events } = data;
  const { balance } = membership;
  const card = cardProgress(balance.total, balance.spendable, campaign.rewardThreshold);
  const firstName = customer.name.split(/\s+/)[0];
  const rewardName = campaign.reward.name;
  const rewardLower = rewardName.charAt(0).toLowerCase() + rewardName.slice(1);
  const credited = events.filter((e) => e.chainTx.status !== "FAILED").slice(0, 8);
  const paused = campaign.lifecycle !== "ACTIVE";

  return (
    <div className="space-y-4 animate-fade-up">
      <BusinessHeader data={data} />

      <section
        aria-labelledby="card-heading"
        className="relative overflow-hidden rounded-3xl bg-forest-800 p-6 text-white shadow-pop"
      >
        <p className="text-sm font-medium text-forest-100">{campaign.name}</p>
        <h1 id="card-heading" className="mt-0.5 text-lg font-semibold">
          Hi {firstName}
        </h1>
        <div className="mt-5 flex items-center gap-5">
          <div className="relative shrink-0">
            <ProgressRing value={card.current} max={card.threshold} ready={card.ready} />
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-[2.5rem] font-semibold leading-none tracking-[-0.04em] tabular-nums">
                {formatNumber(balance.total)}
              </span>
              <span className="mt-1 text-xs font-medium text-forest-100">points</span>
            </div>
          </div>
          <div className="min-w-0 space-y-2">
            {card.ready ? (
              <p className="text-base font-semibold leading-snug">
                Your {rewardLower} is ready! <span className="font-normal text-forest-100">Show your card at the counter.</span>
              </p>
            ) : card.unlocking ? (
              <p className="text-base font-semibold leading-snug">
                You&apos;ve reached {formatNumber(card.threshold)} points!{" "}
                <span className="font-normal text-forest-100">Your {rewardLower} unlocks as soon as your latest points confirm.</span>
              </p>
            ) : (
              <p className="text-base font-semibold leading-snug">
                Only {formatNumber(card.toGo)} points until your {rewardLower}!
              </p>
            )}
            <p className="text-[13px] text-forest-100">
              {formatNumber(card.current)} of {formatNumber(card.threshold)} points
            </p>
          </div>
        </div>
        {balance.pending > 0 ? (
          <p className="mt-5 flex items-center gap-2 rounded-xl bg-white/10 px-3 py-2 text-[13px] text-forest-50">
            <Hourglass className="size-3.5 shrink-0" aria-hidden="true" />
            {formatNumber(balance.pending)} new points are being confirmed. They&apos;ll be ready to use shortly.
          </p>
        ) : null}
      </section>

      {paused ? (
        <Alert tone="warning" title={campaign.lifecycle === "COMPLETED" ? "This programme has ended" : "This programme is paused"}>
          You can&apos;t earn or redeem points right now. Your points are safe.
        </Alert>
      ) : null}

      <section aria-labelledby="reward-heading" className="rounded-2xl border border-line bg-surface p-5 shadow-card">
        <h2 id="reward-heading" className="text-sm font-semibold text-ink">
          Your rewards
        </h2>
        <div className="mt-3 flex items-center gap-4">
          <span className="flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-lime-100 text-forest-800">
            {campaign.reward.imageDataUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- local data URL
              <img src={campaign.reward.imageDataUrl} alt="" className="size-full object-cover" />
            ) : (
              <Gift className="size-6" aria-hidden="true" />
            )}
          </span>
          <div className="min-w-0 flex-1">
            <p className="font-semibold text-ink">{rewardName}</p>
            {campaign.reward.description ? <p className="text-[13px] text-muted">{campaign.reward.description}</p> : null}
            <p className="mt-1 text-[13px] font-medium text-teal-700">{formatNumber(campaign.rewardThreshold)} points</p>
          </div>
          {card.ready ? (
            <span className="rounded-full bg-lime-300 px-2.5 py-1 text-xs font-semibold text-forest-900">Ready</span>
          ) : (
            <span className="shrink-0 text-xs text-muted">{formatNumber(card.toGo)} to go</span>
          )}
        </div>
      </section>

      <section aria-labelledby="qr-heading" className="rounded-2xl border border-line bg-surface p-5 text-center shadow-card">
        <h2 id="qr-heading" className="text-sm font-semibold text-ink">
          Your loyalty card
        </h2>
        <p className="mt-0.5 text-[13px] text-muted">Show this at the counter to earn points or redeem a reward.</p>
        <div className="mx-auto mt-4 w-fit rounded-xl border border-line bg-white p-3">
          <QRCodeSVG
            value={`jiranipoints:customer:${customer.customerCode}`}
            size={168}
            level="M"
            marginSize={1}
            fgColor="#123c32"
            bgColor="#ffffff"
            title={`Loyalty card QR code for ${customer.name}`}
          />
        </div>
        <p className="mt-3 font-mono text-xl font-semibold tracking-[0.12em] text-ink">{customer.customerCode}</p>
        <p className="text-[13px] text-muted">Or tell staff this code</p>
      </section>

      <section aria-labelledby="activity-heading" className="rounded-2xl border border-line bg-surface shadow-card">
        <div className="flex items-center justify-between px-5 pt-5">
          <h2 id="activity-heading" className="text-sm font-semibold text-ink">
            Recent activity
          </h2>
          <Button variant="ghost" size="sm" onClick={onRefresh} aria-label="Refresh card">
            <RefreshCw aria-hidden="true" />
            Refresh
          </Button>
        </div>
        {credited.length === 0 ? (
          <p className="px-5 pb-5 pt-2 text-sm text-muted">No visits yet. Your points will show up here.</p>
        ) : (
          <ul className="divide-y divide-line px-5 pb-2 pt-1">
            {credited.map((e) => (
              <li key={e.id} className="flex items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-ink">{eventLine(e, rewardName)}</p>
                  <p className="text-[13px] text-muted">
                    {new Date(e.createdAt).toLocaleDateString("en-KE", { weekday: "short", day: "numeric", month: "short" })}
                    {e.pointsDelta > 0 && e.chainTx.status !== "CONFIRMED" ? " · confirming" : ""}
                  </p>
                </div>
                <span className={e.pointsDelta > 0 ? "font-semibold tabular-nums text-forest-800" : "font-semibold tabular-nums text-ink-soft"}>
                  {e.pointsDelta > 0 ? "+" : "−"}
                  {formatNumber(Math.abs(e.pointsDelta))}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="how-heading" className="rounded-2xl border border-line bg-surface p-5 shadow-card">
        <h2 id="how-heading" className="flex items-center gap-1.5 text-sm font-semibold text-ink">
          <Sparkles className="size-4 text-teal-600" aria-hidden="true" />
          How you earn
        </h2>
        <ul className="mt-2 space-y-1 text-sm text-ink-soft">
          {ruleLines(campaign.rules).map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
        {campaign.terms ? <p className="mt-3 text-[13px] text-muted">{campaign.terms}</p> : null}
      </section>

      <div className="flex flex-col items-center gap-2 pt-2 text-center text-[13px] text-muted">
        <p className="inline-flex items-center gap-1.5">
          <ShieldCheck className="size-4 text-teal-600" aria-hidden="true" />
          Your points are secured on Cardano. Your name and number stay private.
        </p>
        <Link
          href={`${ROUTES.verify(membership.id)}?campaign=${encodeURIComponent(campaign.id)}`}
          className="font-medium text-teal-700 hover:underline"
        >
          Verify on Cardano
        </Link>
        <button type="button" onClick={onSwitch} className="font-medium text-teal-700 hover:underline">
          Not {firstName}? Use a different card
        </button>
      </div>
    </div>
  );
}

function FindCard({ campaignId, onFound }: { campaignId: string; onFound: (code: string) => void }) {
  const loader = useMemo(() => () => fetchPublicCampaign(campaignId), [campaignId]);
  const { state, retry, retrying } = useResource(loader);
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  if (state.status === "loading") return <PortalSkeleton />;
  if (state.status === "error") {
    return state.notFound ? (
      <div className="rounded-2xl border border-line bg-surface shadow-card">
        <EmptyState Icon={SearchX} title="Programme not found" description="This loyalty programme doesn't exist, or the link is wrong." />
      </div>
    ) : (
      <ErrorState title="We couldn't load this programme" message={state.message} onRetry={() => void retry()} retrying={retrying} />
    );
  }

  async function submit() {
    if (!value.trim()) {
      setError("Enter the code on your card or your phone number.");
      document.getElementById("card-code")?.focus();
      return;
    }
    setChecking(true);
    setError(null);
    try {
      const portal = await fetchPortal(campaignId, value);
      onFound(portal.customer.customerCode);
    } catch (e) {
      setError(
        e instanceof Error && "code" in e && e.code === "NOT_FOUND"
          ? "We couldn't find a card with that code or number in this programme."
          : authErrorMessage(e),
      );
      setChecking(false);
    }
  }

  return (
    <div className="space-y-4 animate-fade-up">
      <BusinessHeader data={state.data} />
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
        className="space-y-4 rounded-2xl border border-line bg-surface p-5 shadow-card"
      >
        <div>
          <h1 className="text-lg font-semibold text-ink">{state.data.campaign.name}</h1>
          <p className="mt-0.5 text-sm text-muted">Open your loyalty card to see your points and rewards.</p>
        </div>
        <Field id="card-code" label="Card code or phone number" hint="Your code looks like JP-BM6M." error={error}>
          {(c) => (
            <Input
              {...c}
              value={value}
              onChange={(e) => setValue(e.target.value)}
              autoComplete="off"
              autoCapitalize="characters"
              placeholder="JP-XXXX or 07XX XXX XXX"
            />
          )}
        </Field>
        <Button type="submit" block size="lg" loading={checking} loadingText="Finding your card…">
          Open my card
        </Button>
      </form>
    </div>
  );
}
