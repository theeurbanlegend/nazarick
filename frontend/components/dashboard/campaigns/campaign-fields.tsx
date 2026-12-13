"use client";

import { useId, useRef, type ReactNode } from "react";
import { ImagePlus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, type FieldControlProps } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/cn";
import { BUSINESS_CATEGORIES } from "@/lib/constants";
import {
  LIMITS,
  type FieldErrors,
  type InfoValues,
  type RewardValues,
  type RulesValues,
} from "./campaign-form";

interface FieldsProps<T> {
  prefix: string;
  values: T;
  errors: FieldErrors<T>;
  onChange: (key: keyof T, value: string) => void;
  onBlur: (key: keyof T) => void;
}

function Counter({ value, max }: { value: string; max: number }) {
  const n = value.trim().length;
  return (
    <span className={cn("text-xs tabular-nums", n > max ? "text-danger-700" : "text-faint")} aria-hidden="true">
      {n}/{max}
    </span>
  );
}

/** Numeric input with a unit on the left (KSh) or right (points). */
function UnitInput({
  control,
  unit,
  side = "right",
  ...props
}: {
  control: FieldControlProps;
  unit: string;
  side?: "left" | "right";
  value: string;
  disabled?: boolean;
  placeholder?: string;
  onChange: (value: string) => void;
  onBlur: () => void;
}) {
  return (
    <div className="relative">
      <Input
        {...control}
        inputMode="numeric"
        autoComplete="off"
        value={props.value}
        disabled={props.disabled}
        placeholder={props.placeholder}
        onChange={(e) => props.onChange(e.target.value)}
        onBlur={props.onBlur}
        className={cn("tabular-nums", side === "left" ? "pl-14" : "pr-20")}
      />
      <span
        className={cn(
          "pointer-events-none absolute top-1/2 -translate-y-1/2 text-sm text-muted",
          side === "left" ? "left-3.5" : "right-3.5",
        )}
        aria-hidden="true"
      >
        {unit}
      </span>
    </div>
  );
}

export function InfoFields({ prefix, values, errors, onChange, onBlur }: FieldsProps<InfoValues>) {
  const id = (k: keyof InfoValues) => `${prefix}-${k}`;
  return (
    <div className="grid gap-5">
      <Field id={id("name")} label="Campaign name" error={errors.name} hint="Customers see this when they join, e.g. The Loyalty Club.">
        {(c) => (
          <Input
            {...c}
            value={values.name}
            maxLength={LIMITS.nameMax + 20}
            onChange={(e) => onChange("name", e.target.value)}
            onBlur={() => onBlur("name")}
          />
        )}
      </Field>
      <Field
        id={id("description")}
        label="Description"
        error={errors.description}
        hint="One or two sentences on how it works."
        labelAction={<Counter value={values.description} max={LIMITS.descriptionMax} />}
      >
        {(c) => (
          <Textarea
            {...c}
            value={values.description}
            onChange={(e) => onChange("description", e.target.value)}
            onBlur={() => onBlur("description")}
          />
        )}
      </Field>
      <Field id={id("category")} label="Business category" error={errors.category}>
        {(c) => (
          <Select
            {...c}
            value={values.category}
            onChange={(e) => onChange("category", e.target.value)}
            onBlur={() => onBlur("category")}
          >
            <option value="" disabled>
              Choose a category
            </option>
            {BUSINESS_CATEGORIES.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <Field
        id={id("terms")}
        label="Terms and conditions"
        optional
        error={errors.terms}
        hint="For example: one qualifying visit per day; rewards can't be exchanged for cash."
        labelAction={<Counter value={values.terms} max={LIMITS.termsMax} />}
      >
        {(c) => (
          <Textarea
            {...c}
            rows={4}
            value={values.terms}
            onChange={(e) => onChange("terms", e.target.value)}
            onBlur={() => onBlur("terms")}
          />
        )}
      </Field>
    </div>
  );
}

export function RulesFields({
  prefix,
  values,
  errors,
  onChange,
  onBlur,
  rateLocked,
}: FieldsProps<RulesValues> & { rateLocked?: boolean }) {
  const id = (k: keyof RulesValues) => `${prefix}-${k}`;
  const unit = (k: keyof RulesValues, unitLabel: string, side: "left" | "right" = "right", disabled?: boolean) =>
    function UnitControl(c: FieldControlProps) {
      return (
        <UnitInput
          control={c}
          unit={unitLabel}
          side={side}
          value={values[k]}
          disabled={disabled}
          onChange={(v) => onChange(k, v)}
          onBlur={() => onBlur(k)}
        />
      );
    };
  return (
    <div className="grid gap-5 sm:grid-cols-2">
      <Field
        id={id("pointsPerVisit")}
        label="Points per qualifying visit"
        error={errors.pointsPerVisit}
        hint="Awarded once per visit, whatever the bill."
      >
        {unit("pointsPerVisit", "points", "right", rateLocked)}
      </Field>
      <Field
        id={id("kesPerPoint")}
        label="Points per amount spent"
        optional
        error={errors.kesPerPoint}
        hint="Customers earn 1 point for every KSh amount you set."
      >
        {unit("kesPerPoint", "KSh", "left", rateLocked)}
      </Field>
      <Field
        id={id("minPurchaseKes")}
        label="Minimum purchase"
        optional
        error={errors.minPurchaseKes}
        hint="Smaller purchases don't earn points."
      >
        {unit("minPurchaseKes", "KSh", "left")}
      </Field>
      <Field
        id={id("welcomeBonus")}
        label="Bonus points on joining"
        optional
        error={errors.welcomeBonus}
        hint="A one-off welcome gift when a customer joins."
      >
        {unit("welcomeBonus", "points")}
      </Field>
    </div>
  );
}

export function RewardFields({
  prefix,
  values,
  errors,
  onChange,
  onBlur,
  thresholdLocked,
  image,
}: FieldsProps<RewardValues> & { thresholdLocked?: boolean; image?: ReactNode }) {
  const id = (k: keyof RewardValues) => `${prefix}-${k}`;
  return (
    <div className="grid gap-5">
      <Field id={id("rewardName")} label="Reward name" error={errors.rewardName} hint="e.g. Free haircut">
        {(c) => (
          <Input
            {...c}
            value={values.rewardName}
            onChange={(e) => onChange("rewardName", e.target.value)}
            onBlur={() => onBlur("rewardName")}
          />
        )}
      </Field>
      <Field
        id={id("rewardDescription")}
        label="Reward description"
        optional
        error={errors.rewardDescription}
        labelAction={<Counter value={values.rewardDescription} max={LIMITS.rewardDescriptionMax} />}
      >
        {(c) => (
          <Textarea
            {...c}
            value={values.rewardDescription}
            onChange={(e) => onChange("rewardDescription", e.target.value)}
            onBlur={() => onBlur("rewardDescription")}
          />
        )}
      </Field>
      <Field
        id={id("threshold")}
        label="Points required to redeem"
        error={errors.threshold}
        hint="How many points one reward costs."
        className="sm:max-w-xs"
      >
        {(c) => (
          <UnitInput
            control={c}
            unit="points"
            value={values.threshold}
            disabled={thresholdLocked}
            onChange={(v) => onChange("threshold", v)}
            onBlur={() => onBlur("threshold")}
          />
        )}
      </Field>
      {image}
    </div>
  );
}

interface RewardImageFieldProps {
  value: string | null;
  error: string | null;
  onChange: (dataUrl: string | null) => void;
  onError: (message: string | null) => void;
}

/** Optional reward picture, kept as a small data URL in this browser. */
export function RewardImageField({ value, error, onChange, onError }: RewardImageFieldProps) {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const errorId = `${inputId}-error`;

  function pick(file: File | undefined) {
    if (!file) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
      onError("Use a PNG, JPG or WebP image.");
      return;
    }
    if (file.size > LIMITS.imageMaxBytes) {
      onError("That image is over 500 KB. Choose a smaller one.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      onError(null);
      onChange(typeof reader.result === "string" ? reader.result : null);
    };
    reader.onerror = () => onError("We couldn't read that file. Try another image.");
    reader.readAsDataURL(file);
  }

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={inputId} className="text-sm font-medium text-ink-soft">
        Reward image <span className="ml-1.5 font-normal text-faint">Optional</span>
      </label>
      <div className="flex items-center gap-4 rounded-lg border border-dashed border-line-strong bg-canvas p-3">
        {value ? (
          // eslint-disable-next-line @next/next/no-img-element -- local data URL preview
          <img src={value} alt="Reward preview" className="size-16 shrink-0 rounded-lg object-cover" />
        ) : (
          <span className="flex size-16 shrink-0 items-center justify-center rounded-lg bg-forest-50 text-forest-700">
            <ImagePlus className="size-6" aria-hidden="true" />
          </span>
        )}
        <div className="min-w-0 flex-1">
          <p className="text-sm text-ink-soft">{value ? "Image added" : "PNG, JPG or WebP, up to 500 KB"}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" onClick={() => inputRef.current?.click()}>
              <ImagePlus aria-hidden="true" />
              {value ? "Replace" : "Upload image"}
            </Button>
            {value ? (
              <Button variant="ghost" size="sm" onClick={() => onChange(null)}>
                <Trash2 aria-hidden="true" />
                Remove
              </Button>
            ) : null}
          </div>
        </div>
        <input
          ref={inputRef}
          id={inputId}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="sr-only"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          onChange={(e) => {
            pick(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </div>
      {error ? (
        <p id={errorId} className="text-[13px] leading-5 text-danger-700">
          {error}
        </p>
      ) : null}
    </div>
  );
}
