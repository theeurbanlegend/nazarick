import { BadgeCheck, ChartNoAxesColumnIncreasing, HandCoins, MousePointerClick } from "lucide-react";
import { Container } from "@/components/ui/container";
import { SectionHeading } from "@/components/ui/section-heading";
import { LANDING_ANCHORS } from "@/lib/constants";
import { ValueCard } from "./value-card";

const VALUES = [
  {
    Icon: MousePointerClick,
    title: "Simple",
    body: "One screen to record a visit, one tap to redeem. Customers join by scanning a QR code with the camera they already have.",
  },
  {
    Icon: HandCoins,
    title: "Affordable",
    body: "Start free. No cards to print, no terminals to buy. Paper stamp cards cost money and get lost; this doesn't.",
  },
  {
    Icon: BadgeCheck,
    title: "Transparent",
    body: "Every point earned and redeemed is recorded on the Cardano blockchain, so neither side can quietly change a balance. Customers never need to know or care.",
  },
  {
    Icon: ChartNoAxesColumnIncreasing,
    title: "Measurable",
    body: "See how many customers came back, how many points went out and which rewards work, so you know the programme pays for itself.",
  },
];

export function WhyJirani() {
  return (
    <section
      id={LANDING_ANCHORS.why}
      aria-labelledby="why-heading"
      className="relative overflow-hidden bg-forest-800 py-20 sm:py-28"
    >
      <div
        className="pointer-events-none absolute -right-40 -top-40 size-[34rem] rounded-full border-[56px] border-forest-700/60"
        aria-hidden="true"
      />
      <Container className="relative">
        <SectionHeading
          inverse
          align="left"
          id="why-heading"
          eyebrow="Why JiraniPoints"
          title="Loyalty that's easy to run and impossible to fake"
          description="Built with Kenyan shop owners in mind, for the way business is done at the counter."
        />
        <ul className="mt-14 grid gap-px overflow-hidden rounded-2xl border border-white/10 bg-white/10 sm:grid-cols-2">
          {VALUES.map((v) => (
            <ValueCard key={v.title} {...v} />
          ))}
        </ul>
      </Container>
    </section>
  );
}
