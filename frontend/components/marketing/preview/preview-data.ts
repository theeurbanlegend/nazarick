/**
 * Illustrative figures for the landing-page product preview only.
 * They show the demo business (Aura Cuts Barbershop) and are not live data.
 */
export const PREVIEW = {
  business: "Aura Cuts Barbershop",
  campaign: "The Loyalty Club",
  metrics: [
    { label: "Customers", value: "248", change: "+18 this week" },
    { label: "Points issued", value: "3,460", change: "+12%" },
    { label: "Returning", value: "64%", change: "+5 pts" },
  ],
  week: [
    { day: "Mon", earned: 90, redeemed: 0 },
    { day: "Tue", earned: 120, redeemed: 100 },
    { day: "Wed", earned: 80, redeemed: 0 },
    { day: "Thu", earned: 150, redeemed: 100 },
    { day: "Fri", earned: 210, redeemed: 0 },
    { day: "Sat", earned: 260, redeemed: 200 },
    { day: "Sun", earned: 140, redeemed: 100 },
  ],
  earn: {
    customer: "Brian Mwangi",
    initials: "BM",
    awarded: 10,
    before: 75,
    after: 85,
    target: 100,
    reward: "free haircut",
  },
} as const;
