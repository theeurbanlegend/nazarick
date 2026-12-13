import Link from "next/link";
import { ArrowRight, Gift, QrCode, SquarePen } from "lucide-react";
import { buttonVariants } from "@/components/ui/button-variants";
import { ROUTES } from "@/lib/constants";

const STEPS = [
  { Icon: SquarePen, text: "Set how customers earn, e.g. 10 points per visit" },
  { Icon: Gift, text: "Choose a reward, e.g. a free service at 100 points" },
  { Icon: QrCode, text: "Print your QR code so customers can join" },
];

/** Shown to merchants who haven't created a campaign yet. */
export function FirstCampaignPanel() {
  return (
    <section
      aria-labelledby="first-campaign-heading"
      className="relative overflow-hidden rounded-2xl bg-forest-800 p-6 text-white shadow-raised sm:p-8"
    >
      <div
        className="pointer-events-none absolute -right-24 -top-24 size-72 rounded-full border-[40px] border-forest-700/70"
        aria-hidden="true"
      />
      <div className="relative grid gap-6 lg:grid-cols-[1.2fr_1fr] lg:items-center">
        <div>
          <p className="text-[13px] font-semibold uppercase tracking-[0.14em] text-lime-300">Get started</p>
          <h2 id="first-campaign-heading" className="mt-2 text-2xl font-semibold tracking-tight">
            Launch your first loyalty campaign
          </h2>
          <p className="mt-2 max-w-md text-[15px] leading-6 text-forest-100">
            Your dashboard fills up as soon as customers start earning. It takes about two minutes to set up.
          </p>
          <Link href={ROUTES.newCampaign} className={buttonVariants({ variant: "accent", size: "lg", className: "mt-6" })}>
            Create campaign
            <ArrowRight aria-hidden="true" />
          </Link>
        </div>
        <ol className="space-y-3">
          {STEPS.map(({ Icon, text }, i) => (
            <li key={text} className="flex items-center gap-3 rounded-xl bg-white/8 p-3 ring-1 ring-white/10">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-lime-300 text-forest-900">
                <Icon className="size-4" aria-hidden="true" />
              </span>
              <span className="text-sm text-forest-50">
                <span className="sr-only">Step {i + 1}: </span>
                {text}
              </span>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
