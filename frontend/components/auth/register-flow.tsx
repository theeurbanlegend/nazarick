"use client";

import { useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { useApi } from "@/api/api-provider";
import { ApiError, type BusinessCategory } from "@/api/types";
import { Stepper } from "@/components/ui/stepper";
import { authErrorMessage } from "@/lib/auth-errors";
import { AUTH_ERROR_MESSAGES, ROUTES } from "@/lib/constants";
import { useSession } from "@/lib/session";
import { toE164Kenya, validateAll, validators, type Validator } from "@/lib/validation";
import { AuthHeading } from "./auth-heading";
import { OnboardingSuccess } from "./onboarding-success";
import { RegisterAccountStep } from "./register-account-step";
import { RegisterBusinessStep } from "./register-business-step";
import type { AccountValues, BusinessValues, FieldErrors } from "./register-types";

const STEPS = ["Your account", "Business profile", "Ready"];

const ACCOUNT_RULES: Record<keyof AccountValues, Validator> = {
  businessName: validators.businessName,
  ownerName: validators.ownerName,
  email: validators.email,
  phone: validators.kePhone,
  password: validators.password,
};

const BUSINESS_RULES: Record<keyof BusinessValues, Validator> = {
  category: (v) => (v ? null : "Choose the option closest to your business."),
  location: validators.location,
  logoUrl: validators.optionalUrl,
  contactEmail: validators.optionalEmail,
};

const HEADINGS = [
  {
    title: "Create your free account",
    description: "Start rewarding your regulars today. No card needed.",
  },
  {
    title: "Tell us about your business",
    description: "Customers see this when they join your loyalty programme.",
  },
];

function focusFirstError(prefix: string, errors: Record<string, unknown>) {
  const first = Object.keys(errors)[0];
  if (!first) return;
  const el =
    document.getElementById(`${prefix}-${first}`) ??
    document.querySelector<HTMLElement>(`[name="${first}"]`);
  el?.focus();
}

export function RegisterFlow() {
  const api = useApi();
  const session = useSession();

  const [step, setStep] = useState(0);
  const [account, setAccount] = useState<AccountValues>({
    businessName: "",
    ownerName: "",
    email: "",
    phone: "",
    password: "",
  });
  const [business, setBusiness] = useState<BusinessValues>({
    category: "",
    location: "",
    logoUrl: "",
    contactEmail: "",
  });
  const [accountErrors, setAccountErrors] = useState<FieldErrors<AccountValues>>({});
  const [businessErrors, setBusinessErrors] = useState<FieldErrors<BusinessValues>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  function goToStep(next: number) {
    setStep(next);
    setFormError(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function submitAccount() {
    const errors = validateAll(account, ACCOUNT_RULES);
    setAccountErrors(errors);
    if (Object.keys(errors).length) return focusFirstError("reg", errors);
    goToStep(1);
  }

  async function submitBusiness() {
    const errors = validateAll(business, BUSINESS_RULES);
    setBusinessErrors(errors);
    if (Object.keys(errors).length) return focusFirstError("reg", errors);

    setSubmitting(true);
    setFormError(null);
    try {
      const auth = await api.register({
        email: account.email.trim(),
        password: account.password,
        business: {
          name: account.businessName.trim(),
          category: business.category as BusinessCategory,
          location: business.location.trim(),
          contactPhone: toE164Kenya(account.phone),
          contactEmail: business.contactEmail.trim() || null,
          logoUrl: business.logoUrl.trim() || null,
        },
      });
      session.signIn(auth, { remember: true, ownerName: account.ownerName.trim() });
      toast.success("Your account is ready");
      setStep(2);
    } catch (error) {
      if (error instanceof ApiError && error.code === "EMAIL_TAKEN") {
        setAccountErrors({ email: AUTH_ERROR_MESSAGES.EMAIL_TAKEN });
        goToStep(0);
      } else {
        setFormError(authErrorMessage(error));
      }
    } finally {
      setSubmitting(false);
    }
  }

  if (step === 2) {
    return (
      <div className="space-y-8">
        <Stepper steps={STEPS} current={2} />
        <OnboardingSuccess ownerName={account.ownerName} businessName={account.businessName.trim()} />
      </div>
    );
  }

  return (
    <div className="space-y-7">
      <Stepper steps={STEPS} current={step} />
      <AuthHeading {...HEADINGS[step]} />

      {step === 0 ? (
        <RegisterAccountStep
          values={account}
          errors={accountErrors}
          formError={formError}
          onChange={(key, value) => {
            setAccount((v) => ({ ...v, [key]: value }));
            if (accountErrors[key]) setAccountErrors((e) => ({ ...e, [key]: undefined }));
          }}
          onBlur={(key) => {
            if (!account[key]) return;
            setAccountErrors((e) => ({ ...e, [key]: ACCOUNT_RULES[key](account[key]) ?? undefined }));
          }}
          onSubmit={submitAccount}
        />
      ) : (
        <RegisterBusinessStep
          values={business}
          errors={businessErrors}
          formError={formError}
          submitting={submitting}
          onChange={(key, value) => {
            setBusiness((v) => ({ ...v, [key]: value }));
            if (businessErrors[key]) setBusinessErrors((e) => ({ ...e, [key]: undefined }));
          }}
          onBlur={(key) => {
            if (!business[key]) return;
            setBusinessErrors((e) => ({ ...e, [key]: BUSINESS_RULES[key](business[key]) ?? undefined }));
          }}
          onBack={() => goToStep(0)}
          onSubmit={submitBusiness}
        />
      )}

      {step === 0 ? (
        <p className="text-center text-sm text-muted">
          Already have an account?{" "}
          <Link href={ROUTES.login} className="font-semibold text-forest-800 hover:underline">
            Log in
          </Link>
        </p>
      ) : null}
    </div>
  );
}
