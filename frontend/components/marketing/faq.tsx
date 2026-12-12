import { Container } from "@/components/ui/container";
import { SectionHeading } from "@/components/ui/section-heading";
import { LANDING_ANCHORS } from "@/lib/constants";
import { FaqItem } from "./faq-item";

const FAQS = [
  {
    question: "Do my customers need to download an app?",
    answer:
      "No. Customers scan your QR code with their phone camera and get a personal loyalty card in the browser. They show their code at the counter whenever they want to earn or redeem.",
  },
  {
    question: "Do I or my customers need to understand crypto?",
    answer:
      "Not at all. Nobody needs a wallet, tokens or an exchange account. Cardano works in the background as a public record of points earned and redeemed. You'll see a small status next to each transaction, and that's it.",
  },
  {
    question: "Why use a blockchain for loyalty points?",
    answer:
      "Because it makes the programme trustworthy for both sides. Points can't be quietly inflated or deleted, customers can check their balance independently, and the record survives even if a provider shuts down.",
  },
  {
    question: "Can staff give out as many points as they like?",
    answer:
      "No. Staff enter the purchase and JiraniPoints applies your campaign rule. Points are calculated on our servers, every action is logged against the staff member, and each reward can only be redeemed once.",
  },
  {
    question: "What do I need to get started?",
    answer:
      "A phone, tablet or laptop with internet. Create your account, set up a campaign, then print or display your QR code. You can be up and running in minutes.",
  },
  {
    question: "How much does it cost?",
    answer:
      "The Free plan covers one campaign and is free forever. Growth (KSh 1,500/month) and Business (KSh 4,000/month) add more campaigns, branding, analytics, multiple locations and staff accounts.",
  },
];

export function Faq() {
  return (
    <section
      id={LANDING_ANCHORS.faq}
      aria-labelledby="faq-heading"
      className="border-t border-line bg-surface py-20 sm:py-28"
    >
      <Container className="grid gap-12 lg:grid-cols-[1fr_1.6fr] lg:gap-16">
        <SectionHeading
          id="faq-heading"
          align="left"
          eyebrow="FAQ"
          title="Questions business owners ask us"
          description="Can't find your answer? Email us and we'll get back to you."
        />
        <div className="border-t border-line lg:border-t-0">
          {FAQS.map((f) => (
            <FaqItem key={f.question} {...f} />
          ))}
        </div>
      </Container>
    </section>
  );
}
