import type { BusinessCategory, ErrorCode } from "@/api/types";

export const BRAND = {
  name: "JiraniPoints",
  tagline: "Make every visit count.",
  contactEmail: "hello@jiranipoints.africa",
  city: "Nairobi, Kenya",
  /** Fixed rather than computed: render-time clocks break prerendering. */
  copyrightYear: 2026,
} as const;

export const ROUTES = {
  home: "/",
  login: "/login",
  register: "/register",
  forgotPassword: "/forgot-password",
  dashboard: "/dashboard",
  campaigns: "/dashboard/campaigns",
  newCampaign: "/dashboard/campaigns/new",
  campaign: (id: string) => `/dashboard/campaigns/${encodeURIComponent(id)}`,
  customers: "/dashboard/customers",
  customer: (id: string) => `/dashboard/customers/${encodeURIComponent(id)}`,
  campaignCustomers: (id: string) => `/dashboard/customers?campaign=${encodeURIComponent(id)}`,
  earn: "/dashboard/earn",
  earnFor: (customerId: string) => `/dashboard/earn?customer=${encodeURIComponent(customerId)}`,
  redeem: "/dashboard/redeem",
  redeemFor: (customerId: string) => `/dashboard/redeem?customer=${encodeURIComponent(customerId)}`,
  transaction: (eventId: string) => `/dashboard/transactions?event=${encodeURIComponent(eventId)}`,
  /** Customer-facing loyalty card (public). */
  portal: (campaignId: string, customerCode?: string) =>
    `/rewards/${encodeURIComponent(campaignId)}${customerCode ? `?code=${encodeURIComponent(customerCode)}` : ""}`,
  /** Customer-facing "Verify on Cardano" for one membership. */
  verify: (membershipId: string) => `/me/verify/${encodeURIComponent(membershipId)}`,
  join: (joinCode: string) => `/join/${encodeURIComponent(joinCode)}`,
  transactions: "/dashboard/transactions",
  rewards: "/dashboard/rewards",
  analytics: "/dashboard/analytics",
  settings: "/dashboard/settings",
} as const;

/** Sidebar order. Icons are mapped in components/dashboard/shell/nav-icons.ts. */
export const DASHBOARD_NAV = [
  { key: "overview", label: "Overview", href: ROUTES.dashboard },
  { key: "campaigns", label: "Campaigns", href: ROUTES.campaigns },
  { key: "customers", label: "Customers", href: ROUTES.customers },
  { key: "earn", label: "Record visit", href: ROUTES.earn },
  { key: "redeem", label: "Redeem reward", href: ROUTES.redeem },
  { key: "transactions", label: "Transactions", href: ROUTES.transactions },
  { key: "rewards", label: "Rewards", href: ROUTES.rewards },
  { key: "analytics", label: "Analytics", href: ROUTES.analytics },
  { key: "settings", label: "Settings", href: ROUTES.settings },
] as const;

export type DashboardNavKey = (typeof DASHBOARD_NAV)[number]["key"];

export const LANDING_ANCHORS = {
  howItWorks: "how-it-works",
  businesses: "businesses",
  why: "why-jiranipoints",
  pricing: "pricing",
  faq: "faq",
} as const;

export const STORAGE_KEYS = {
  session: "jp.session",
  ownerNames: "jp.ownerNames",
  mockDb: "jp.mock.db",
  mockLoyalty: "jp.mock.loyalty",
  mockIdempotency: "jp.mock.idempotency",
  prefs: "jp.prefs",
  portalCode: "jp.portal.code",
  customerToken: "jp.customer.token",
  readNotifications: "jp.notifications.read",
} as const;

/** Mock-mode demo account (seeded by api/mock-api.ts). */
export const DEMO_ACCOUNT = {
  email: "demo@auracuts.co.ke",
  password: "jirani-demo",
  ownerName: "Wanjiru Njoroge",
} as const;

export const MOCK_LATENCY_MS = 650;

export const VALIDATION = {
  passwordMin: 8,
  businessNameMin: 2,
  businessNameMax: 80,
  ownerNameMin: 2,
  ownerNameMax: 80,
  locationMax: 120,
} as const;

export const BUSINESS_CATEGORIES: ReadonlyArray<{
  value: BusinessCategory;
  label: string;
}> = [
  { value: "BARBERSHOP", label: "Barbershop" },
  { value: "SALON", label: "Salon & beauty" },
  { value: "CAFE", label: "Café" },
  { value: "RESTAURANT", label: "Restaurant" },
  { value: "BOUTIQUE", label: "Boutique" },
  { value: "CAR_WASH", label: "Car wash" },
  { value: "OTHER", label: "Other" },
];

/** UI copy per stable API error code. Falls back to the server message. */
export const AUTH_ERROR_MESSAGES: Partial<Record<ErrorCode | "NETWORK", string>> = {
  UNAUTHENTICATED: "That email and password don't match an account. Check them and try again.",
  MERCHANT_SUSPENDED:
    "This business account is suspended. Contact JiraniPoints support to restore access.",
  RATE_LIMITED: "Too many attempts. Wait a minute, then try again.",
  EMAIL_TAKEN: "An account with this email already exists. Log in instead?",
  NETWORK: "We couldn't reach JiraniPoints. Check your connection and try again.",
};

export type PricingTier = {
  id: "free" | "growth" | "business";
  name: string;
  price: string;
  period: string;
  description: string;
  features: string[];
  cta: string;
  highlighted?: boolean;
};

export const PRICING_TIERS: PricingTier[] = [
  {
    id: "free",
    name: "Free",
    price: "KSh 0",
    period: "forever",
    description: "Try digital loyalty with your regulars. No card, no commitment.",
    features: [
      "One loyalty campaign",
      "Limited monthly activity",
      "Customer QR codes and join link",
      "Earn and redeem at the counter",
      "Cardano-verified points history",
    ],
    cta: "Start for free",
  },
  {
    id: "growth",
    name: "Growth",
    price: "KSh 1,500",
    period: "per month",
    description: "For busy shops ready to turn visits into a habit.",
    features: [
      "Everything in Free",
      "Multiple campaigns",
      "Your branding on the customer card",
      "Returning-customer analytics",
    ],
    cta: "Choose Growth",
    highlighted: true,
  },
  {
    id: "business",
    name: "Business",
    price: "KSh 4,000",
    period: "per month",
    description: "For businesses with more than one branch or a team at the till.",
    features: [
      "Everything in Growth",
      "Multiple locations",
      "Staff accounts and permissions",
      "Advanced reporting",
    ],
    cta: "Choose Business",
  },
];
