"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Rocket } from "lucide-react";
import { toast } from "sonner";
import type { CampaignRecord } from "@/api/loyalty-model";
import type { BusinessCategory } from "@/api/types";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";
import { PageHeader } from "@/components/ui/page-header";
import { Stepper } from "@/components/ui/stepper";
import { authErrorMessage } from "@/lib/auth-errors";
import { ROUTES } from "@/lib/constants";
import { createCampaign } from "@/lib/merchant-store";
import { useSession } from "@/lib/session";
import { validateAll } from "@/lib/validation";
import { InfoFields, RewardFields, RewardImageField, RulesFields } from "./campaign-fields";
import {
  focusFirstError,
  INFO_RULES,
  REWARD_RULES,
  RULES_RULES,
  toRules,
  validateRules,
  type FieldErrors,
  type InfoValues,
  type RewardValues,
  type RulesValues,
} from "./campaign-form";
import { CampaignPublished } from "./campaign-published";
import { CampaignReview } from "./campaign-review";

const STEPS = ["Information", "Earning rules", "Rewards", "Review"];
const PREFIX = "cmp";

const HEADINGS = [
  { title: "Campaign information", description: "Name your campaign and tell customers what it's about." },
  { title: "How customers earn points", description: "Reward visits, spending, or both." },
  { title: "The reward", description: "What customers get, and how many points it takes." },
  { title: "Review and publish", description: "Check everything. You can still edit the details later." },
];

/** Keeps a step's field errors in sync as the merchant types and leaves fields. */
function useStepErrors<T extends object>(validateField: (key: keyof T, values: T) => string | null) {
  const [errors, setErrors] = useState<FieldErrors<T>>({});
  return {
    errors,
    setErrors,
    clear: (key: keyof T) => setErrors((e) => (e[key] ? { ...e, [key]: undefined } : e)),
    blur: (key: keyof T, values: T) => {
      if (!String(values[key] ?? "").trim()) return;
      setErrors((e) => ({ ...e, [key]: validateField(key, values) ?? undefined }));
    },
  };
}

export function CampaignWizard() {
  const { business } = useSession();
  const [step, setStep] = useState(0);
  const [draftInfo, setInfo] = useState<InfoValues>({ name: "", description: "", category: "", terms: "" });
  // The session may still be loading when the wizard mounts (it renders hidden
  // until then), so the merchant's own category is the default until they pick one.
  const info: InfoValues = { ...draftInfo, category: draftInfo.category || business?.category || "" };
  const [rules, setRules] = useState<RulesValues>({ pointsPerVisit: "", kesPerPoint: "", minPurchaseKes: "", welcomeBonus: "" });
  const [reward, setReward] = useState<RewardValues>({ rewardName: "", rewardDescription: "", threshold: "" });
  const [image, setImage] = useState<string | null>(null);
  const [imageError, setImageError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [published, setPublished] = useState<CampaignRecord | null>(null);

  const infoErrors = useStepErrors<InfoValues>((k, v) => INFO_RULES[k](v[k]));
  const rulesErrors = useStepErrors<RulesValues>((k, v) => RULES_RULES[k](v[k]));
  const rewardErrors = useStepErrors<RewardValues>((k, v) => REWARD_RULES[k](v[k]));

  function goTo(next: number) {
    setStep(next);
    setFormError(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  /** Validates a step; returns true when it's complete. */
  function check(index: number): boolean {
    if (index === 0) {
      const errors = validateAll(info, INFO_RULES);
      infoErrors.setErrors(errors);
      if (Object.keys(errors).length) {
        focusFirstError(PREFIX, errors);
        return false;
      }
    }
    if (index === 1) {
      const errors = validateRules(rules, (v) => validateAll(v, RULES_RULES));
      rulesErrors.setErrors(errors);
      if (Object.keys(errors).length) {
        focusFirstError(PREFIX, errors);
        return false;
      }
    }
    if (index === 2) {
      const errors = validateAll(reward, REWARD_RULES);
      rewardErrors.setErrors(errors);
      if (Object.keys(errors).length || imageError) {
        focusFirstError(PREFIX, errors);
        return false;
      }
    }
    return true;
  }

  function next() {
    if (check(step)) goTo(step + 1);
  }

  async function publish() {
    // Re-check every step in case something was edited and left invalid.
    for (let i = 0; i < 3; i++) {
      if (!check(i)) return goTo(i);
    }
    if (!business) return setFormError("Your session has ended. Please log in again.");
    setSubmitting(true);
    setFormError(null);
    try {
      const record = await createCampaign(business, {
        name: info.name.trim(),
        description: info.description.trim(),
        category: info.category as BusinessCategory,
        terms: info.terms.trim() || null,
        rules: toRules(rules),
        reward: { name: reward.rewardName.trim(), description: reward.rewardDescription.trim(), imageDataUrl: image },
        rewardThreshold: Number(reward.threshold),
      });
      toast.success("Campaign published", { description: `${record.name} is live. Join code ${record.joinCode}.` });
      setPublished(record);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (error) {
      setFormError(authErrorMessage(error));
    } finally {
      setSubmitting(false);
    }
  }

  if (published) return <CampaignPublished campaign={published} />;

  const heading = HEADINGS[step];

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="space-y-4">
        <Link href={ROUTES.campaigns} className="inline-flex items-center gap-1.5 text-sm font-medium text-teal-700 hover:underline">
          <ArrowLeft className="size-4" aria-hidden="true" />
          Campaigns
        </Link>
        <PageHeader title="Create a campaign" description="Four short steps, then your QR code is ready to print." />
      </div>

      <section className="rounded-xl border border-line bg-surface shadow-card">
        <div className="border-b border-line px-5 py-4 sm:px-6">
          <Stepper steps={STEPS} current={step} label="Campaign setup progress" />
        </div>

        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            if (step < 3) next();
            else void publish();
          }}
          className="space-y-6 p-5 sm:p-6"
        >
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-faint">
              Step {step + 1} of {STEPS.length}
            </p>
            <h2 className="mt-1 text-lg font-semibold text-ink">{heading.title}</h2>
            <p className="mt-0.5 text-sm text-muted">{heading.description}</p>
          </div>

          {formError ? <Alert tone="danger" title="We couldn't publish your campaign">{formError}</Alert> : null}

          {step === 0 ? (
            <InfoFields
              prefix={PREFIX}
              values={info}
              errors={infoErrors.errors}
              onChange={(k, v) => {
                setInfo((s) => ({ ...s, [k]: v }));
                infoErrors.clear(k);
              }}
              onBlur={(k) => infoErrors.blur(k, info)}
            />
          ) : null}

          {step === 1 ? (
            <RulesFields
              prefix={PREFIX}
              values={rules}
              errors={rulesErrors.errors}
              onChange={(k, v) => {
                setRules((s) => ({ ...s, [k]: v }));
                rulesErrors.clear(k);
                if (k === "kesPerPoint") rulesErrors.clear("pointsPerVisit");
              }}
              onBlur={(k) => rulesErrors.blur(k, rules)}
            />
          ) : null}

          {step === 2 ? (
            <RewardFields
              prefix={PREFIX}
              values={reward}
              errors={rewardErrors.errors}
              onChange={(k, v) => {
                setReward((s) => ({ ...s, [k]: v }));
                rewardErrors.clear(k);
              }}
              onBlur={(k) => rewardErrors.blur(k, reward)}
              image={<RewardImageField value={image} error={imageError} onChange={setImage} onError={setImageError} />}
            />
          ) : null}

          {step === 3 ? (
            <CampaignReview info={info} rules={toRules(rules)} reward={reward} image={image} onEdit={goTo} />
          ) : null}

          <div className="flex flex-col-reverse gap-3 border-t border-line pt-5 sm:flex-row sm:items-center sm:justify-between">
            {step > 0 ? (
              <Button variant="secondary" onClick={() => goTo(step - 1)} disabled={submitting}>
                <ArrowLeft aria-hidden="true" />
                Back
              </Button>
            ) : (
              <Link href={ROUTES.campaigns} className={buttonVariants({ variant: "ghost" })}>
                Cancel
              </Link>
            )}
            {step < 3 ? (
              <Button type="submit">
                Continue
                <ArrowRight aria-hidden="true" />
              </Button>
            ) : (
              <Button type="submit" variant="accent" loading={submitting} loadingText="Publishing…">
                <Rocket aria-hidden="true" />
                Publish campaign
              </Button>
            )}
          </div>
        </form>
      </section>
    </div>
  );
}
