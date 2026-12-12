import { LANDING_ANCHORS } from "@/lib/constants";

export const NAV_LINKS = [
  { label: "How it works", href: `/#${LANDING_ANCHORS.howItWorks}` },
  { label: "Businesses", href: `/#${LANDING_ANCHORS.businesses}` },
  { label: "Why JiraniPoints", href: `/#${LANDING_ANCHORS.why}` },
  { label: "Pricing", href: `/#${LANDING_ANCHORS.pricing}` },
  { label: "FAQ", href: `/#${LANDING_ANCHORS.faq}` },
] as const;
