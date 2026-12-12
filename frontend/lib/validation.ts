import { VALIDATION } from "./constants";

/** Each validator returns an error message, or null when the value is valid. */
export type Validator = (value: string) => string | null;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
/** Kenyan mobile: 07XX / 01XX local, or +254 / 254 followed by 7XX / 1XX. */
const KE_PHONE_RE = /^(?:\+?254|0)(?:7|1)\d{8}$/;

export const validators = {
  required:
    (label: string): Validator =>
    (v) =>
      v.trim() ? null : `Enter your ${label}.`,

  email: ((v) => {
    if (!v.trim()) return "Enter your email address.";
    return EMAIL_RE.test(v.trim()) ? null : "Enter a valid email, like name@business.co.ke.";
  }) as Validator,

  optionalEmail: ((v) =>
    !v.trim() || EMAIL_RE.test(v.trim())
      ? null
      : "Enter a valid email, or leave this blank.") as Validator,

  password: ((v) => {
    if (!v) return "Create a password.";
    return v.length >= VALIDATION.passwordMin
      ? null
      : `Use at least ${VALIDATION.passwordMin} characters.`;
  }) as Validator,

  loginPassword: ((v) => (v ? null : "Enter your password.")) as Validator,

  businessName: ((v) => {
    const t = v.trim();
    if (!t) return "Enter your business name.";
    if (t.length < VALIDATION.businessNameMin) return "Business name is too short.";
    if (t.length > VALIDATION.businessNameMax)
      return `Keep it under ${VALIDATION.businessNameMax} characters.`;
    return null;
  }) as Validator,

  ownerName: ((v) => {
    const t = v.trim();
    if (!t) return "Enter your full name.";
    if (t.length < VALIDATION.ownerNameMin) return "Name is too short.";
    if (t.length > VALIDATION.ownerNameMax)
      return `Keep it under ${VALIDATION.ownerNameMax} characters.`;
    return null;
  }) as Validator,

  kePhone: ((v) => {
    if (!v.trim()) return "Enter your phone number.";
    return KE_PHONE_RE.test(compactPhone(v))
      ? null
      : "Enter a Kenyan mobile number, like 0712 345 678.";
  }) as Validator,

  location: ((v) => {
    const t = v.trim();
    if (!t) return "Enter your business location.";
    return t.length <= VALIDATION.locationMax
      ? null
      : `Keep it under ${VALIDATION.locationMax} characters.`;
  }) as Validator,

  optionalUrl: ((v) => {
    const t = v.trim();
    if (!t) return null;
    try {
      const u = new URL(t);
      return u.protocol === "https:" || u.protocol === "http:"
        ? null
        : "Use a link that starts with https://";
    } catch {
      return "Enter a full link, like https://example.com/logo.png";
    }
  }) as Validator,
};

function compactPhone(v: string) {
  return v.replace(/[\s()-]/g, "");
}

/** Normalises a Kenyan mobile number to E.164 (+2547XXXXXXXX). */
export function toE164Kenya(v: string): string {
  const c = compactPhone(v);
  if (c.startsWith("+254")) return c;
  if (c.startsWith("254")) return `+${c}`;
  if (c.startsWith("0")) return `+254${c.slice(1)}`;
  return c;
}

/** Runs validators over a record of values; returns only the failing fields. */
export function validateAll<K extends string>(
  values: Record<K, string>,
  rules: Partial<Record<K, Validator>>,
): Partial<Record<K, string>> {
  const errors: Partial<Record<K, string>> = {};
  for (const key of Object.keys(rules) as K[]) {
    const rule = rules[key];
    const message = rule?.(values[key] ?? "");
    if (message) errors[key] = message;
  }
  return errors;
}
