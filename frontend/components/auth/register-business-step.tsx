import type { FormEvent } from "react";
import { ArrowLeft, CircleAlert } from "lucide-react";
import type { BusinessCategory } from "@/api/types";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { CategoryPicker } from "./category-picker";
import type { BusinessValues, FieldErrors } from "./register-types";

interface RegisterBusinessStepProps {
  values: BusinessValues;
  errors: FieldErrors<BusinessValues>;
  formError?: string | null;
  submitting: boolean;
  onChange: (key: keyof BusinessValues, value: string) => void;
  onBlur: (key: keyof BusinessValues) => void;
  onBack: () => void;
  onSubmit: () => void;
}

export function RegisterBusinessStep({
  values,
  errors,
  formError,
  submitting,
  onChange,
  onBlur,
  onBack,
  onSubmit,
}: RegisterBusinessStepProps) {
  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    onSubmit();
  };

  return (
    <form noValidate onSubmit={handleSubmit} className="space-y-6">
      {formError ? <Alert tone="danger">{formError}</Alert> : null}

      <div className="flex flex-col gap-2">
        <span id="reg-category-label" className="text-sm font-medium text-ink-soft">
          What kind of business is it?
        </span>
        <CategoryPicker
          name="category"
          labelledBy="reg-category-label"
          value={values.category}
          onChange={(v: BusinessCategory) => onChange("category", v)}
          invalid={Boolean(errors.category)}
          describedBy={errors.category ? "reg-category-error" : undefined}
        />
        {errors.category ? (
          <p id="reg-category-error" className="flex items-center gap-1.5 text-[13px] text-danger-700">
            <CircleAlert className="size-3.5" aria-hidden="true" />
            {errors.category}
          </p>
        ) : null}
      </div>

      <Field
        id="reg-location"
        label="Location"
        error={errors.location}
        hint="The street or area customers know you by."
      >
        {(control) => (
          <Input
            {...control}
            autoComplete="street-address"
            placeholder="e.g. Moi Avenue, Nairobi CBD"
            value={values.location}
            onChange={(e) => onChange("location", e.target.value)}
            onBlur={() => onBlur("location")}
          />
        )}
      </Field>

      <Field
        id="reg-contactEmail"
        label="Customer contact email"
        optional
        error={errors.contactEmail}
        hint="Shown to customers if they need to reach you."
      >
        {(control) => (
          <Input
            {...control}
            type="email"
            inputMode="email"
            placeholder="hello@business.co.ke"
            value={values.contactEmail}
            onChange={(e) => onChange("contactEmail", e.target.value)}
            onBlur={() => onBlur("contactEmail")}
          />
        )}
      </Field>

      <Field
        id="reg-logoUrl"
        label="Logo link"
        optional
        error={errors.logoUrl}
        hint="A link to your logo image. You can add or change it later."
      >
        {(control) => (
          <Input
            {...control}
            type="url"
            inputMode="url"
            placeholder="https://…"
            value={values.logoUrl}
            onChange={(e) => onChange("logoUrl", e.target.value)}
            onBlur={() => onBlur("logoUrl")}
          />
        )}
      </Field>

      <div className="flex flex-col-reverse gap-3 sm:flex-row">
        <Button variant="secondary" size="lg" onClick={onBack} disabled={submitting} className="sm:w-auto" block>
          <ArrowLeft aria-hidden="true" />
          Back
        </Button>
        <Button type="submit" size="lg" block loading={submitting} loadingText="Creating your account…">
          Create account
        </Button>
      </div>
    </form>
  );
}
