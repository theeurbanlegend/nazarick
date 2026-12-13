"use client";

import { env } from "@/lib/env";
import { useEffect, useId, useRef, useState } from "react";
import { ImagePlus, ShieldCheck, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useApi } from "@/api/api-provider";
import type { BusinessCategory, BusinessProfileInput } from "@/api/types";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { authErrorMessage } from "@/lib/auth-errors";
import { BUSINESS_CATEGORIES, STORAGE_KEYS } from "@/lib/constants";
import { formatDate, formatPhoneKe } from "@/lib/format";
import { useSession } from "@/lib/session";
import { toE164Kenya, validateAll, validators, type Validator } from "@/lib/validation";
import { MerchantAvatar } from "../shell/merchant-avatar";

const LOGO_MAX_BYTES = 500 * 1024;

type ProfileValues = {
  name: string;
  category: string;
  location: string;
  contactPhone: string;
  contactEmail: string;
};

const PROFILE_RULES: Partial<Record<keyof ProfileValues, Validator>> = {
  name: validators.businessName,
  category: (v) => (v ? null : "Choose a category."),
  location: validators.location,
  contactPhone: (v) => (v.trim() ? validators.kePhone(v) : null),
  contactEmail: validators.optionalEmail,
};

function Section({ id, title, description, children }: { id: string; title: string; description: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="rounded-xl border border-line bg-surface shadow-card">
      <div className="border-b border-line px-5 py-4 sm:px-6">
        <h2 id={id} className="text-base font-semibold text-ink">
          {title}
        </h2>
        <p className="mt-0.5 text-[13px] text-muted">{description}</p>
      </div>
      {children}
    </section>
  );
}

export function SettingsScreen() {
  const { business, user } = useSession();
  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader title="Settings" description="Your business profile, account and notifications." />
      {business && user ? (
        <>
          <BusinessProfileForm key={business.id} />
          <AccountForm />
          <NotificationPreferences />
          <DataAndCardano />
        </>
      ) : (
        <div className="space-y-6" role="status" aria-label="Loading settings">
          <Skeleton className="h-96 w-full rounded-xl" />
          <Skeleton className="h-48 w-full rounded-xl" />
        </div>
      )}
    </div>
  );
}

function BusinessProfileForm() {
  const api = useApi();
  const { business, token, setBusiness } = useSession();
  const initial: ProfileValues = {
    name: business?.name ?? "",
    category: business?.category ?? "",
    location: business?.location ?? "",
    contactPhone: business?.contactPhone ? formatPhoneKe(business.contactPhone) : "",
    contactEmail: business?.contactEmail ?? "",
  };
  const [values, setValues] = useState(initial);
  const [logo, setLogo] = useState<string | null>(business?.logoUrl ?? null);
  const [errors, setErrors] = useState<Partial<Record<keyof ProfileValues, string>>>({});
  const [logoError, setLogoError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const logoInputId = useId();

  const dirty = JSON.stringify(values) !== JSON.stringify(initial) || logo !== (business?.logoUrl ?? null);

  // Warn before leaving the page with unsaved changes.
  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);

  if (!business || !token) return null;

  const set = (key: keyof ProfileValues) => (v: string) => {
    setValues((s) => ({ ...s, [key]: v }));
    if (errors[key]) setErrors((e) => ({ ...e, [key]: undefined }));
  };

  function pickLogo(file: File | undefined) {
    if (!file) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
      setLogoError("Use a PNG, JPG or WebP image.");
      return;
    }
    if (file.size > LOGO_MAX_BYTES) {
      setLogoError("That image is over 500 KB. Choose a smaller one.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setLogoError(null);
      setLogo(typeof reader.result === "string" ? reader.result : null);
    };
    reader.onerror = () => setLogoError("We couldn't read that file. Try another image.");
    reader.readAsDataURL(file);
  }

  async function save() {
    const found = validateAll(values, PROFILE_RULES);
    setErrors(found);
    const first = (Object.keys(PROFILE_RULES) as (keyof ProfileValues)[]).find((k) => found[k]);
    if (first) {
      document.getElementById(`profile-${first}`)?.focus();
      return;
    }
    setSaving(true);
    setSaveError(null);
    try {
      const body: BusinessProfileInput = {
        name: values.name,
        category: values.category as BusinessCategory,
        location: values.location,
        logoUrl: logo,
        contactPhone: values.contactPhone.trim() ? toE164Kenya(values.contactPhone) : null,
        contactEmail: values.contactEmail.trim() || null,
      };
      const updated = await api.updateBusinessProfile(token!, body);
      setBusiness(updated);
      toast.success("Business profile saved", { description: "Customers see these details when they join." });
    } catch (e) {
      setSaveError(authErrorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Section id="profile-heading" title="Business profile" description="Shown to customers on your join page and loyalty cards.">
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <div className="space-y-5 p-5 sm:p-6">
          <div className="flex flex-col gap-1.5">
            <label htmlFor={logoInputId} className="text-sm font-medium text-ink-soft">
              Logo <span className="ml-1.5 font-normal text-faint">Optional</span>
            </label>
            <div className="flex items-center gap-4 rounded-lg border border-dashed border-line-strong bg-canvas p-3">
              <MerchantAvatar name={values.name || business.name} logoUrl={logo} className="size-16 rounded-xl text-lg" />
              <div className="min-w-0 flex-1">
                <p className="text-sm text-ink-soft">{logo ? "Logo added" : "PNG, JPG or WebP, up to 500 KB. Square works best."}</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button variant="secondary" size="sm" onClick={() => fileRef.current?.click()}>
                    <ImagePlus aria-hidden="true" />
                    {logo ? "Replace" : "Upload logo"}
                  </Button>
                  {logo ? (
                    <Button variant="ghost" size="sm" onClick={() => setLogo(null)}>
                      <Trash2 aria-hidden="true" />
                      Remove
                    </Button>
                  ) : null}
                </div>
              </div>
              <input
                ref={fileRef}
                id={logoInputId}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="sr-only"
                aria-invalid={logoError ? true : undefined}
                onChange={(e) => {
                  pickLogo(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
            </div>
            {logoError ? (
              <p role="alert" className="text-[13px] text-danger-700">
                {logoError}
              </p>
            ) : null}
          </div>

          <div className="grid gap-5 sm:grid-cols-2">
            <Field id="profile-name" label="Business name" error={errors.name}>
              {(c) => <Input {...c} value={values.name} onChange={(e) => set("name")(e.target.value)} autoComplete="organization" />}
            </Field>
            <Field id="profile-category" label="Category" error={errors.category}>
              {(c) => (
                <Select {...c} value={values.category} onChange={(e) => set("category")(e.target.value)}>
                  <option value="" disabled>
                    Choose a category
                  </option>
                  {BUSINESS_CATEGORIES.map((cat) => (
                    <option key={cat.value} value={cat.value}>
                      {cat.label}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          </div>
          <Field id="profile-location" label="Location" hint="Street and area, e.g. Moi Avenue, Nairobi CBD." error={errors.location}>
            {(c) => <Input {...c} value={values.location} onChange={(e) => set("location")(e.target.value)} autoComplete="street-address" />}
          </Field>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field id="profile-contactPhone" label="Contact phone" optional error={errors.contactPhone}>
              {(c) => (
                <Input
                  {...c}
                  type="tel"
                  inputMode="tel"
                  placeholder="0712 345 678"
                  value={values.contactPhone}
                  onChange={(e) => set("contactPhone")(e.target.value)}
                  autoComplete="tel"
                />
              )}
            </Field>
            <Field id="profile-contactEmail" label="Contact email" optional error={errors.contactEmail}>
              {(c) => (
                <Input
                  {...c}
                  type="email"
                  placeholder="hello@business.co.ke"
                  value={values.contactEmail}
                  onChange={(e) => set("contactEmail")(e.target.value)}
                  autoComplete="email"
                />
              )}
            </Field>
          </div>
          {saveError ? (
            <Alert tone="danger" title="Your changes weren't saved">
              {saveError}
            </Alert>
          ) : null}
        </div>
        <div className="flex flex-col-reverse gap-2 border-t border-line px-5 py-4 sm:flex-row sm:items-center sm:justify-end sm:px-6">
          {dirty ? <p className="text-[13px] text-muted sm:mr-auto">You have unsaved changes.</p> : null}
          <Button
            variant="secondary"
            disabled={!dirty || saving}
            onClick={() => {
              setValues(initial);
              setLogo(business.logoUrl ?? null);
              setErrors({});
              setLogoError(null);
              setSaveError(null);
            }}
          >
            Discard changes
          </Button>
          <Button type="submit" loading={saving} loadingText="Saving…" disabled={!dirty}>
            Save profile
          </Button>
        </div>
      </form>
    </Section>
  );
}

function AccountForm() {
  const { user, ownerName, setOwnerName } = useSession();
  const [name, setName] = useState(ownerName ?? "");
  const [error, setError] = useState<string | null>(null);
  if (!user) return null;
  const dirty = name.trim() !== (ownerName ?? "");
  return (
    <Section id="account-heading" title="Account" description="The person who signs in to manage this business.">
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          const problem = validators.ownerName(name);
          setError(problem);
          if (problem) {
            document.getElementById("account-owner")?.focus();
            return;
          }
          setOwnerName(name.trim());
          toast.success("Account details saved");
        }}
      >
        <div className="space-y-5 p-5 sm:p-6">
          <Field id="account-owner" label="Your name" error={error}>
            {(c) => <Input {...c} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" placeholder="e.g. Amina Wanjiru" />}
          </Field>
          <dl className="grid gap-4 text-sm sm:grid-cols-3">
            <div>
              <dt className="text-muted">Sign-in email</dt>
              <dd className="mt-0.5 break-words font-medium text-ink">{user.email}</dd>
            </div>
            <div>
              <dt className="text-muted">Role</dt>
              <dd className="mt-0.5">
                <Badge tone="brand">{user.role === "ADMIN" ? "Admin" : "Owner"}</Badge>
              </dd>
            </div>
            <div>
              <dt className="text-muted">Member since</dt>
              <dd className="mt-0.5 font-medium text-ink">{formatDate(user.createdAt)}</dd>
            </div>
          </dl>
          <p className="text-[13px] text-muted">To change your sign-in email or password, contact JiraniPoints support.</p>
        </div>
        <div className="flex justify-end border-t border-line px-5 py-4 sm:px-6">
          <Button type="submit" disabled={!dirty}>
            Save account
          </Button>
        </div>
      </form>
    </Section>
  );
}

const PREFS = [
  { key: "dailySummary", label: "Daily summary email", hint: "Visits, points and rewards from the day before." },
  { key: "rewardReady", label: "When a customer reaches a reward", hint: "So staff can mention it on their next visit." },
  { key: "chainFailures", label: "When a Cardano record fails", hint: "Failed records mean points weren't credited." },
] as const;

type Prefs = Record<(typeof PREFS)[number]["key"], boolean>;
const DEFAULT_PREFS: Prefs = { dailySummary: true, rewardReady: true, chainFailures: true };

function NotificationPreferences() {
  const { user } = useSession();
  const [prefs, setPrefs] = useState<Prefs>(DEFAULT_PREFS);
  const storageKey = `${STORAGE_KEYS.prefs}.${user?.id ?? "anon"}`;

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(storageKey);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time read from browser storage
      if (raw) setPrefs({ ...DEFAULT_PREFS, ...(JSON.parse(raw) as Partial<Prefs>) });
    } catch {
      /* keep defaults */
    }
  }, [storageKey]);

  const toggle = (key: keyof Prefs, value: boolean) => {
    const next = { ...prefs, [key]: value };
    setPrefs(next);
    window.localStorage.setItem(storageKey, JSON.stringify(next));
    toast.success("Notification preferences saved");
  };

  return (
    <Section id="notifications-heading" title="Notifications" description="Saved on this device until email notifications launch.">
      <ul className="divide-y divide-line">
        {PREFS.map((p) => (
          <li key={p.key} className="px-5 py-4 sm:px-6">
            <Checkbox
              id={`pref-${p.key}`}
              checked={prefs[p.key]}
              onChange={(e) => toggle(p.key, e.target.checked)}
              label={
                <span>
                  <span className="block font-medium text-ink">{p.label}</span>
                  <span className="block text-[13px] text-muted">{p.hint}</span>
                </span>
              }
            />
          </li>
        ))}
      </ul>
    </Section>
  );
}

function DataAndCardano() {
  return (
    <Section id="cardano-heading" title="Data and Cardano" description="How your loyalty records are kept.">
      <div className="space-y-3 p-5 text-sm text-ink-soft sm:p-6">
        <p className="flex gap-2.5">
          <ShieldCheck className="mt-0.5 size-4 shrink-0 text-teal-600" aria-hidden="true" />
          Points earned and redeemed are recorded on Cardano so they can&apos;t be changed later. Customer names, phone numbers
          and emails are never written on-chain.
        </p>
        {env.apiMode === "mock" ? (
          <p className="rounded-lg bg-canvas px-3 py-2.5 text-[13px] text-muted">
            Demo mode: no blockchain transactions are sent. Cardano statuses are simulated on the preprod test network, and
            no wallet or keys are needed.
          </p>
        ) : null}
      </div>
    </Section>
  );
}
