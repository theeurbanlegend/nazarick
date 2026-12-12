import type { BusinessCategory } from "@/api/types";

export type AccountValues = {
  businessName: string;
  ownerName: string;
  email: string;
  phone: string;
  password: string;
};

export type BusinessValues = {
  category: BusinessCategory | "";
  location: string;
  logoUrl: string;
  contactEmail: string;
};

export type FieldErrors<T> = Partial<Record<keyof T, string>>;
