"use client";

import { useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { Gift, SearchX, ShieldCheck, Sparkles } from "lucide-react";
import { ApiError } from "@/api/types";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { authErrorMessage } from "@/lib/auth-errors";
import { ROUTES, STORAGE_KEYS } from "@/lib/constants";
import { formatNumber } from "@/lib/format";
import { fetchPublicCampaign, joinCampaign } from "@/lib/loyalty-service";
import { useResource } from "@/lib/use-resource";
import { validators } from "@/lib/validation";
import { ruleLines } from "../dashboard/campaigns/campaign-meta";
import { BusinessHeader } from "./business-header";
import { PortalSkeleton } from "./portal-skeleton";

/** Where a campaign's QR code leads: join in seconds with a name and a phone number or email. */
export function JoinScreen() {
  const { code: rawCode } = useParams<{ code: string }>();
  const code = decodeURIComponent(rawCode);
  const router = useRouter();
  const loader = useMemo(() => () => fetchPublicCampaign(code), [code]);
  const { state, retry, retrying } = useResource(loader);
  const [name, setName] = useState("");
  const [contact, setContact] = useState("");
  const [consent, setConsent] = useState(false);
  const [errors, setErrors] = useState<{ name?: string; contact?: string; consent?: string }>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  if (state.status === "loading") return <PortalSkeleton />;
  if (state.status === "error") {
    return state.notFound ? (
      <div className="rounded-2xl border border-line bg-surface shadow-card">
        <EmptyState
          Icon={SearchX}
          title="Programme not found"
          description="This join link doesn't match a loyalty programme. Ask the business for their QR code."
        />
      </div>
    ) : (
      <ErrorState title="We couldn't load this programme" message={state.message} onRetry={() => void retry()} retrying={retrying} />
    );
  }

  const { campaign } = state.data;
  const open = campaign.lifecycle === "ACTIVE";
  const isEmail = contact.includes("@");

  async function submit() {
    const found = {
      name: name.trim().length < 1 ? "Enter your first name." : name.trim().length > 40 ? "Keep it under 40 characters." : undefined,
      contact: !contact.trim()
        ? "Enter your phone number or email."
        : ((isEmail ? validators.email(contact) : validators.kePhone(contact)) ?? undefined),
      consent: consent ? undefined : "Please accept to join.",
    };
    setErrors(found);
    const first = (["name", "contact", "consent"] as const).find((k) => found[k]);
    if (first) {
      document.getElementById(`join-${first}`)?.focus();
      return;
    }
    setSubmitting(true);
    setSubmitError(null);
    try {
      const result = await joinCampaign(code, {
        displayName: name.trim(),
        contact: { type: isEmail ? "EMAIL" : "PHONE", value: contact.trim() },
        consent: true,
      });
      window.localStorage.setItem(`${STORAGE_KEYS.portalCode}.${result.campaignId}`, result.customerCode);
      router.push(ROUTES.portal(result.campaignId, result.customerCode));
    } catch (e) {
      setSubmitError(e instanceof ApiError && e.code === "CAMPAIGN_PAUSED" ? e.message : authErrorMessage(e));
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-4 animate-fade-up">
      <BusinessHeader data={state.data} />

      <section className="rounded-3xl bg-forest-800 p-6 text-white shadow-pop">
        <p className="text-sm font-medium text-forest-100">Join the loyalty programme</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-[-0.02em]">{campaign.name}</h1>
        {campaign.description ? <p className="mt-2 text-sm leading-6 text-forest-100">{campaign.description}</p> : null}
        <div className="mt-5 flex items-center gap-3 rounded-2xl bg-white/10 p-3">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-lime-300 text-forest-900">
            <Gift className="size-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="font-semibold">{campaign.reward.name}</p>
            <p className="text-[13px] text-forest-100">at {formatNumber(campaign.rewardThreshold)} points</p>
          </div>
        </div>
        <ul className="mt-4 space-y-1 text-sm text-forest-50">
          {ruleLines(campaign.rules).map((line) => (
            <li key={line} className="flex items-center gap-2">
              <Sparkles className="size-3.5 shrink-0 text-lime-300" aria-hidden="true" />
              {line}
            </li>
          ))}
        </ul>
      </section>

      {open ? (
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
          className="space-y-4 rounded-2xl border border-line bg-surface p-5 shadow-card"
        >
          <Field id="join-name" label="Your first name" error={errors.name}>
            {(c) => <Input {...c} value={name} onChange={(e) => setName(e.target.value)} autoComplete="given-name" placeholder="e.g. Wanjiku" />}
          </Field>
          <Field
            id="join-contact"
            label="Phone number or email"
            hint="We use this to find your card if you lose it. It's never shared or put on the blockchain."
            error={errors.contact}
          >
            {(c) => (
              <Input
                {...c}
                value={contact}
                onChange={(e) => setContact(e.target.value)}
                autoComplete="tel"
                inputMode={isEmail ? "email" : "tel"}
                placeholder="0712 345 678"
              />
            )}
          </Field>
          <div className="space-y-1.5">
            <Checkbox
              id="join-consent"
              checked={consent}
              onChange={(e) => setConsent(e.target.checked)}
              aria-invalid={errors.consent ? true : undefined}
              aria-describedby={errors.consent ? "join-consent-error" : undefined}
              label={`I agree that ${state.data.business?.name ?? "this business"} keeps my name and contact for this programme.`}
            />
            {errors.consent ? (
              <p id="join-consent-error" className="text-[13px] text-danger-700">
                {errors.consent}
              </p>
            ) : null}
          </div>
          {submitError ? (
            <Alert tone="danger" title="You weren't joined">
              {submitError}
            </Alert>
          ) : null}
          <Button type="submit" block size="lg" loading={submitting} loadingText="Joining…">
            Join and get my card
          </Button>
          <p className="flex items-start gap-1.5 text-[13px] text-muted">
            <ShieldCheck className="mt-0.5 size-4 shrink-0 text-teal-600" aria-hidden="true" />
            No app or wallet needed. Your points are secured on Cardano.
          </p>
        </form>
      ) : (
        <Alert tone="warning" title={campaign.lifecycle === "COMPLETED" ? "This programme has ended" : "This programme is paused"}>
          It isn&apos;t taking new members right now. Ask at the counter about their current offers.
        </Alert>
      )}
    </div>
  );
}
