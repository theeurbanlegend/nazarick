import { Container } from "@/components/ui/container";
import { SectionHeading } from "@/components/ui/section-heading";
import { LANDING_ANCHORS, PRICING_TIERS } from "@/lib/constants";
import { PricingCard } from "./pricing-card";

export function Pricing() {
  return (
    <section id={LANDING_ANCHORS.pricing} aria-labelledby="pricing-heading" className="py-20 sm:py-28">
      <Container>
        <SectionHeading
          id="pricing-heading"
          eyebrow="Pricing"
          title="Less than the cost of printing stamp cards"
          description="Start free with one campaign. Upgrade when your regulars are asking for more."
        />
        <ul className="mx-auto mt-16 grid max-w-md gap-6 lg:max-w-none lg:grid-cols-3 lg:items-center">
          {PRICING_TIERS.map((tier) => (
            <PricingCard key={tier.id} tier={tier} />
          ))}
        </ul>
        <p className="mt-10 text-center text-sm text-muted">
          Prices in Kenyan shillings. Launch pricing, to be confirmed with our first pilot merchants.
        </p>
      </Container>
    </section>
  );
}
