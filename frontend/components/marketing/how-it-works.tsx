import { Gift, QrCode, Sparkles, SquarePen } from "lucide-react";
import { Container } from "@/components/ui/container";
import { SectionHeading } from "@/components/ui/section-heading";
import { LANDING_ANCHORS } from "@/lib/constants";
import { StepCard } from "./step-card";

const STEPS = [
  {
    Icon: SquarePen,
    title: "Create a campaign",
    body: "Set a simple rule, like 10 points per visit, and a reward, like a free haircut at 100 points. Takes two minutes.",
  },
  {
    Icon: QrCode,
    title: "Customers scan",
    body: "Print your QR code for the counter. Customers scan with their phone camera and join in seconds. No app to download.",
  },
  {
    Icon: Sparkles,
    title: "Customers earn",
    body: "At checkout, scan the customer's code and enter the purchase. Points follow your rule automatically.",
  },
  {
    Icon: Gift,
    title: "Customers redeem",
    body: "When they reach the target, redeem their reward in one tap. Each reward can only be claimed once.",
  },
];

export function HowItWorks() {
  return (
    <section
      id={LANDING_ANCHORS.howItWorks}
      aria-labelledby="how-heading"
      className="border-y border-line bg-surface py-20 sm:py-28"
    >
      <Container>
        <SectionHeading
          id="how-heading"
          eyebrow="How it works"
          title="A loyalty programme your customers actually use"
          description="Four steps, no hardware, no training day. If your staff can use WhatsApp, they can run JiraniPoints."
        />
        <ol className="mt-14 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map((step, i) => (
            <StepCard key={step.title} index={i + 1} {...step} />
          ))}
        </ol>
      </Container>
    </section>
  );
}
