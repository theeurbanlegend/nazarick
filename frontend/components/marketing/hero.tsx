import Link from "next/link";
import { ArrowRight, ShieldCheck, Smartphone, WalletMinimal } from "lucide-react";
import { buttonVariants } from "@/components/ui/button-variants";
import { Container } from "@/components/ui/container";
import { LANDING_ANCHORS, ROUTES } from "@/lib/constants";
import { ProductPreview } from "./preview/product-preview";

const TRUST_POINTS = [
  { Icon: WalletMinimal, label: "No app or wallet for customers" },
  { Icon: Smartphone, label: "Works on any phone" },
  { Icon: ShieldCheck, label: "Every point verifiable on Cardano" },
];

export function Hero() {
  return (
    <section className="relative overflow-hidden pb-24 pt-10 sm:pt-16 lg:pb-32 lg:pt-20">
      <Container className="grid items-center gap-16 lg:grid-cols-[1.02fr_1fr] lg:gap-12">
        <div className="flex flex-col items-start animate-fade-up">
          <span className="inline-flex items-center gap-2 rounded-full border border-forest-100 bg-surface py-1 pl-1 pr-3 text-[13px] font-medium text-forest-700 shadow-card">
            <span className="rounded-full bg-lime-300 px-2 py-0.5 text-xs font-semibold text-forest-900">
              New
            </span>
            Digital loyalty for neighbourhood businesses
          </span>

          <h1 className="mt-6 text-[2.6rem] font-semibold leading-[1.05] tracking-[-0.035em] text-forest-900 sm:text-5xl lg:text-display">
            Turn first-time buyers into{" "}
            <span className="relative whitespace-nowrap text-teal-600">
              loyal customers
              <svg
                className="absolute -bottom-2 left-0 h-3 w-full text-lime-300"
                viewBox="0 0 200 12"
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                <path d="M2 9c40-6 120-8 196-3" stroke="currentColor" strokeWidth="5" fill="none" strokeLinecap="round" />
              </svg>
            </span>
            .
          </h1>

          <p className="mt-6 max-w-xl text-lg leading-8 text-muted">
            JiraniPoints replaces paper stamp cards with a simple digital loyalty programme.
            Customers scan your QR code, earn points every visit and redeem rewards you choose,
            while you see exactly who keeps coming back.
          </p>

          <div className="mt-8 flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
            <Link href={ROUTES.register} className={buttonVariants({ size: "lg" })}>
              Start for free
              <ArrowRight aria-hidden="true" />
            </Link>
            <Link
              href={`#${LANDING_ANCHORS.howItWorks}`}
              className={buttonVariants({ variant: "secondary", size: "lg" })}
            >
              See how it works
            </Link>
          </div>

          <ul className="mt-9 flex flex-col gap-x-6 gap-y-2.5 text-sm text-ink-soft sm:flex-row sm:flex-wrap">
            {TRUST_POINTS.map(({ Icon, label }) => (
              <li key={label} className="inline-flex items-center gap-2">
                <Icon className="size-4 text-teal-600" aria-hidden="true" />
                {label}
              </li>
            ))}
          </ul>
        </div>

        <div className="animate-fade-up [animation-delay:120ms]">
          <ProductPreview />
        </div>
      </Container>
    </section>
  );
}
