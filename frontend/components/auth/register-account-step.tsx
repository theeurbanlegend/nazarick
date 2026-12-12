import type { FormEvent } from "react";
import { ArrowRight } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { VALIDATION } from "@/lib/constants";
import type { AccountValues, FieldErrors } from "./register-types";

interface RegisterAccountStepProps {
  values: AccountValues;
  errors: FieldErrors<AccountValues>;
  formError?: string | null;
  onChange: (key: keyof AccountValues, value: string) => void;
  onBlur: (key: keyof AccountValues) => void;
  onSubmit: () => void;
}

export function RegisterAccountStep({
  values,
  errors,
  formError,
  onChange,
  onBlur,
  onSubmit,
}: RegisterAccountStepProps) {
  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    onSubmit();
  };

  return (
    <form noValidate onSubmit={handleSubmit} className="space-y-5">
      {formError ? <Alert tone="danger">{formError}</Alert> : null}

      <Field id="reg-businessName" label="Business name" error={errors.businessName}>
        {(control) => (
          <Input
            {...control}
            autoComplete="organization"
            placeholder="e.g. Aura Cuts Barbershop"
            value={values.businessName}
            onChange={(e) => onChange("businessName", e.target.value)}
            onBlur={() => onBlur("businessName")}
          />
        )}
      </Field>

      <Field id="reg-ownerName" label="Your full name" error={errors.ownerName}>
        {(control) => (
          <Input
            {...control}
            autoComplete="name"
            placeholder="e.g. Wanjiru Njoroge"
            value={values.ownerName}
            onChange={(e) => onChange("ownerName", e.target.value)}
            onBlur={() => onBlur("ownerName")}
          />
        )}
      </Field>

      <div className="grid gap-5 sm:grid-cols-2">
        <Field id="reg-email" label="Email" error={errors.email}>
          {(control) => (
            <Input
              {...control}
              type="email"
              autoComplete="email"
              inputMode="email"
              placeholder="you@business.co.ke"
              value={values.email}
              onChange={(e) => onChange("email", e.target.value)}
              onBlur={() => onBlur("email")}
            />
          )}
        </Field>
        <Field id="reg-phone" label="Phone number" error={errors.phone}>
          {(control) => (
            <Input
              {...control}
              type="tel"
              autoComplete="tel"
              inputMode="tel"
              placeholder="0712 345 678"
              value={values.phone}
              onChange={(e) => onChange("phone", e.target.value)}
              onBlur={() => onBlur("phone")}
            />
          )}
        </Field>
      </div>

      <Field
        id="reg-password"
        label="Password"
        error={errors.password}
        hint={`At least ${VALIDATION.passwordMin} characters.`}
      >
        {(control) => (
          <PasswordInput
            {...control}
            autoComplete="new-password"
            placeholder="Create a password"
            value={values.password}
            onChange={(e) => onChange("password", e.target.value)}
            onBlur={() => onBlur("password")}
          />
        )}
      </Field>

      <Button type="submit" size="lg" block>
        Continue
        <ArrowRight aria-hidden="true" />
      </Button>
    </form>
  );
}
