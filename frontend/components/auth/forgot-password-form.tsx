"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { ArrowLeft, Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { BRAND, ROUTES } from "@/lib/constants";
import { validators } from "@/lib/validation";
import { AuthHeading } from "./auth-heading";

/**
 * The API has no password-reset operation yet, so this screen doesn't pretend
 * to send an email: it routes the request to support instead.
 */
export function ForgotPasswordForm() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const message = validators.email(email);
    setError(message);
    if (message) {
      document.getElementById("forgot-email")?.focus();
      return;
    }
    setSubmitted(true);
  }

  if (submitted) {
    const subject = encodeURIComponent("Password reset request");
    const body = encodeURIComponent(`Please help me reset the password for ${email.trim()}.`);
    return (
      <div className="space-y-7">
        <span className="flex size-12 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
          <Mail className="size-6" aria-hidden="true" />
        </span>
        <AuthHeading
          title="Let's get you back in"
          description={
            <>
              Self-service password reset is coming soon. Until then, email our support team from{" "}
              <span className="font-medium text-ink">{email.trim()}</span> and we&apos;ll reset it for
              you.
            </>
          }
        />
        <div className="space-y-3">
          <a
            href={`mailto:${BRAND.contactEmail}?subject=${subject}&body=${body}`}
            className={buttonVariants({ size: "lg", block: true })}
          >
            Email {BRAND.contactEmail}
          </a>
          <Link href={ROUTES.login} className={buttonVariants({ variant: "secondary", size: "lg", block: true })}>
            <ArrowLeft aria-hidden="true" />
            Back to log in
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-7">
      <AuthHeading
        title="Forgot your password?"
        description="Enter the email you signed up with and we'll help you reset it."
      />
      <form noValidate onSubmit={onSubmit} className="space-y-5">
        <Field id="forgot-email" label="Email" error={error}>
          {(control) => (
            <Input
              {...control}
              type="email"
              autoComplete="email"
              inputMode="email"
              placeholder="you@business.co.ke"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                setError(null);
              }}
            />
          )}
        </Field>
        <Button type="submit" size="lg" block>
          Continue
        </Button>
      </form>
      <Link
        href={ROUTES.login}
        className="flex items-center justify-center gap-1.5 text-sm font-medium text-muted hover:text-forest-800"
      >
        <ArrowLeft className="size-4" aria-hidden="true" />
        Back to log in
      </Link>
    </div>
  );
}
