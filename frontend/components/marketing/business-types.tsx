import { Brush, CarFront, Coffee, Scissors, Shirt, UtensilsCrossed } from "lucide-react";
import { Container } from "@/components/ui/container";
import { SectionHeading } from "@/components/ui/section-heading";
import { LANDING_ANCHORS } from "@/lib/constants";
import { BusinessTypeCard } from "./business-type-card";

const BUSINESSES = [
  { Icon: Scissors, name: "Barbershops", example: "10 points a visit. The 10th cut is on the house." },
  { Icon: Brush, name: "Salons", example: "KSh 500 off a treatment after eight appointments." },
  { Icon: UtensilsCrossed, name: "Restaurants", example: "1 point per KSh 100. Lunch for two at 500 points." },
  { Icon: Coffee, name: "Cafés", example: "Buy nine coffees, the tenth one is on us." },
  { Icon: Shirt, name: "Boutiques", example: "Members get early access and KSh 1,000 vouchers." },
  { Icon: CarFront, name: "Car washes", example: "Every sixth full wash is free for regulars." },
];

export function BusinessTypes() {
  return (
    <section id={LANDING_ANCHORS.businesses} aria-labelledby="biz-heading" className="py-20 sm:py-28">
      <Container>
        <SectionHeading
          id="biz-heading"
          eyebrow="Built for businesses like yours"
          title="Made for the shops your neighbourhood depends on"
          description="If your business runs on regulars, JiraniPoints gives them a reason to come back to you rather than the place next door."
        />
        <ul className="mt-14 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {BUSINESSES.map((b) => (
            <BusinessTypeCard key={b.name} {...b} />
          ))}
        </ul>
      </Container>
    </section>
  );
}
