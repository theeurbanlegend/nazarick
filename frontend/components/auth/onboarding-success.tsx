import Link from "next/link";
import { ArrowRight, Check, Gift, Printer, SquarePen } from "lucide-react";
import { buttonVariants } from "@/components/ui/button-variants";
import { ROUTES } from "@/lib/constants";

const NEXT_STEPS = [
  { Icon: SquarePen, title: "Create your first campaign", body: "Choose how customers earn and what they win." },
  { Icon: Printer, title: "Put your QR code on the counter", body: "Customers scan it to join in seconds." },
  { Icon: Gift, title: "Record a visit", body: "Award points at checkout and watch regulars return." },
];

export function OnboardingSuccess({ ownerName, businessName }: { ownerName: string; businessName: string }) {
  const firstName = ownerName.trim().split(/\s+/)[0];
  return (
    <div className="space-y-8">
      <div className="space-y-4">
        <span className="flex size-14 items-center justify-center rounded-2xl bg-lime-300 text-forest-900 animate-fade-up">
          <Check className="size-7" strokeWidth={2.75} aria-hidden="true" />
        </span>
        <div className="space-y-2">
          <h1 className="text-[1.75rem] font-semibold leading-tight tracking-[-0.025em] text-ink">
            Karibu, {firstName}!
          </h1>
          <p className="text-[15px] leading-6 text-muted">
            <span className="font-medium text-ink">{businessName}</span> is set up on JiraniPoints.
            Here&apos;s how to welcome your first loyal customers.
          </p>
        </div>
      </div>

      <ol className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface shadow-card">
        {NEXT_STEPS.map(({ Icon, title, body }, i) => (
          <li key={title} className="flex items-start gap-3.5 p-4">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-forest-50 text-forest-800">
              <Icon className="size-4" aria-hidden="true" />
            </span>
            <div>
              <p className="text-sm font-semibold text-ink">
                <span className="sr-only">Step {i + 1}: </span>
                {title}
              </p>
              <p className="mt-0.5 text-[13px] text-muted">{body}</p>
            </div>
          </li>
        ))}
      </ol>

      <Link href={ROUTES.dashboard} className={buttonVariants({ size: "lg", block: true })}>
        Go to my dashboard
        <ArrowRight aria-hidden="true" />
      </Link>
    </div>
  );
}
