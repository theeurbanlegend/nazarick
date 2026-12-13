"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useApi } from "@/api/api-provider";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { authErrorMessage } from "@/lib/auth-errors";
import { DEMO_ACCOUNT, ROUTES } from "@/lib/constants";
import { env } from "@/lib/env";
import { useSession } from "@/lib/session";
import { validateAll, validators } from "@/lib/validation";
import { AuthHeading } from "./auth-heading";
import { DemoAccountHint } from "./demo-account-hint";

type Values = { email: string; password: string };
type Errors = Partial<Record<keyof Values, string>>;

const RULES = { email: validators.email, password: validators.loginPassword };

export function LoginForm() {
  const api = useApi();
  const session = useSession();
  const router = useRouter();

  const [values, setValues] = useState<Values>({ email: "", password: "" });
  const [errors, setErrors] = useState<Errors>({});
  const [remember, setRemember] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const update = (key: keyof Values) => (value: string) => {
    setValues((v) => ({ ...v, [key]: value }));
    if (errors[key]) setErrors((e) => ({ ...e, [key]: undefined }));
    setFormError(null);
  };

  const blur = (key: keyof Values) => () => {
    if (!values[key]) return;
    setErrors((e) => ({ ...e, [key]: RULES[key](values[key]) ?? undefined }));
  };

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const found = validateAll(values, RULES);
    setErrors(found);
    if (Object.keys(found).length) {
      document.getElementById(`login-${Object.keys(found)[0]}`)?.focus();
      return;
    }

    setSubmitting(true);
    setFormError(null);
    try {
      const auth = await api.login({ email: values.email.trim(), password: values.password });
      session.signIn(auth, { remember });
      toast.success(`Welcome back${auth.business ? `, ${auth.business.name}` : ""}`);
      router.push(ROUTES.dashboard);
    } catch (error) {
      setFormError(authErrorMessage(error));
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-7">
      <AuthHeading
        title="Welcome back"
        description="Log in to manage your loyalty programme and serve customers at the counter."
      />

      {env.apiMode === "mock" ? (
        <DemoAccountHint
          onUse={() => {
            setValues({ email: DEMO_ACCOUNT.email, password: DEMO_ACCOUNT.password });
            setErrors({});
            setFormError(null);
          }}
        />
      ) : null}

      <form noValidate onSubmit={onSubmit} className="space-y-5">
        {formError ? <Alert tone="danger">{formError}</Alert> : null}

        <Field id="login-email" label="Email" error={errors.email}>
          {(control) => (
            <Input
              {...control}
              type="email"
              autoComplete="email"
              inputMode="email"
              placeholder="you@business.co.ke"
              value={values.email}
              onChange={(e) => update("email")(e.target.value)}
              onBlur={blur("email")}
            />
          )}
        </Field>

        <Field
          id="login-password"
          label="Password"
          error={errors.password}
          labelAction={
            <Link
              href={ROUTES.forgotPassword}
              className="text-[13px] font-medium text-teal-700 hover:underline"
            >
              Forgot password?
            </Link>
          }
        >
          {(control) => (
            <PasswordInput
              {...control}
              autoComplete="current-password"
              placeholder="Your password"
              value={values.password}
              onChange={(e) => update("password")(e.target.value)}
              onBlur={blur("password")}
            />
          )}
        </Field>

        <Checkbox
          id="login-remember"
          label="Keep me signed in on this device"
          checked={remember}
          onChange={(e) => setRemember(e.target.checked)}
        />

        <Button type="submit" size="lg" block loading={submitting} loadingText="Signing in…">
          Log in
        </Button>
      </form>

      <p className="text-center text-sm text-muted">
        New to JiraniPoints?{" "}
        <Link href={ROUTES.register} className="font-semibold text-forest-800 hover:underline">
          Create a free account
        </Link>
      </p>
    </div>
  );
}
