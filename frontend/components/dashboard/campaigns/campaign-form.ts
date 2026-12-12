import type { CampaignRecord, CampaignRules } from "@/api/loyalty-model";
import type { BusinessCategory } from "@/api/types";
import type { Validator } from "@/lib/validation";

/** Form values are strings (as typed); converted on submit. */
export interface InfoValues {
  name: string;
  description: string;
  category: BusinessCategory | "";
  terms: string;
}

export interface RulesValues {
  pointsPerVisit: string;
  kesPerPoint: string;
  minPurchaseKes: string;
  welcomeBonus: string;
}

export interface RewardValues {
  rewardName: string;
  rewardDescription: string;
  threshold: string;
}

export type FieldErrors<T> = Partial<Record<keyof T, string>>;

export const LIMITS = {
  nameMin: 2,
  nameMax: 80,
  descriptionMax: 280,
  termsMax: 1000,
  rewardNameMax: 140,
  rewardDescriptionMax: 280,
  imageMaxBytes: 500 * 1024,
} as const;

function text(label: string, { min = 0, max, required = false }: { min?: number; max: number; required?: boolean }): Validator {
  return (v) => {
    const t = v.trim();
    if (!t) return required ? `Enter ${label}.` : null;
    if (t.length < min) return `Use at least ${min} characters.`;
    if (t.length > max) return `Keep it under ${max} characters (${t.length} now).`;
    return null;
  };
}

function wholeNumber(label: string, { required = false, max = 100_000 }: { required?: boolean; max?: number } = {}): Validator {
  return (v) => {
    const t = v.trim();
    if (!t) return required ? `Enter ${label}.` : null;
    if (!/^\d+$/.test(t)) return "Use a whole number, like 10.";
    const n = Number(t);
    if (n < 1) return "Use a number of 1 or more.";
    if (n > max) return `Use a number up to ${max.toLocaleString("en-KE")}.`;
    return null;
  };
}

export const INFO_RULES: Record<keyof InfoValues, Validator> = {
  name: text("a campaign name", { min: LIMITS.nameMin, max: LIMITS.nameMax, required: true }),
  description: text("a short description", { max: LIMITS.descriptionMax, required: true }),
  category: (v) => (v ? null : "Choose a business category."),
  terms: text("terms", { max: LIMITS.termsMax }),
};

export const RULES_RULES: Record<keyof RulesValues, Validator> = {
  pointsPerVisit: wholeNumber("points per visit", { max: 1000 }),
  kesPerPoint: wholeNumber("an amount", { max: 100_000 }),
  minPurchaseKes: wholeNumber("a minimum purchase", { max: 1_000_000 }),
  welcomeBonus: wholeNumber("bonus points", { max: 10_000 }),
};

export const REWARD_RULES: Record<keyof RewardValues, Validator> = {
  rewardName: text("a reward name", { min: 2, max: LIMITS.rewardNameMax, required: true }),
  rewardDescription: text("a reward description", { max: LIMITS.rewardDescriptionMax }),
  threshold: wholeNumber("the points required", { required: true, max: 100_000 }),
};

/** Field checks plus the cross-field rule: at least one way to earn points. */
export function validateRules(values: RulesValues, check: (v: RulesValues) => FieldErrors<RulesValues>) {
  const errors = check(values);
  if (!values.pointsPerVisit.trim() && !values.kesPerPoint.trim() && !errors.pointsPerVisit) {
    errors.pointsPerVisit = "Add points per visit, points per amount spent, or both.";
  }
  return errors;
}

const toNumber = (v: string) => (v.trim() ? Number(v.trim()) : null);

export function toRules(values: RulesValues): CampaignRules {
  return {
    pointsPerVisit: toNumber(values.pointsPerVisit),
    kesPerPoint: toNumber(values.kesPerPoint),
    minPurchaseKes: toNumber(values.minPurchaseKes),
    welcomeBonus: toNumber(values.welcomeBonus),
  };
}

const fromNumber = (n: number | null) => (n === null ? "" : String(n));

export function valuesFromRecord(c: CampaignRecord): { info: InfoValues; rules: RulesValues; reward: RewardValues } {
  return {
    info: { name: c.name, description: c.description, category: c.category, terms: c.terms ?? "" },
    rules: {
      pointsPerVisit: fromNumber(c.rules.pointsPerVisit),
      kesPerPoint: fromNumber(c.rules.kesPerPoint),
      minPurchaseKes: fromNumber(c.rules.minPurchaseKes),
      welcomeBonus: fromNumber(c.rules.welcomeBonus),
    },
    reward: {
      rewardName: c.reward.name,
      rewardDescription: c.reward.description,
      threshold: String(c.rewardThreshold),
    },
  };
}

/** Moves focus to the first invalid field (ids are `${prefix}-${field}`). */
export function focusFirstError(prefix: string, errors: Record<string, unknown>) {
  const first = Object.keys(errors).find((k) => errors[k]);
  if (first) document.getElementById(`${prefix}-${first}`)?.focus();
}
