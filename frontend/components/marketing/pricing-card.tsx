import Link from "next/link";
import { Check } from "lucide-react";
import { buttonVariants } from "@/components/ui/button-variants";
import { cn } from "@/lib/cn";
import { ROUTES, type PricingTier } from "@/lib/constants";

export function PricingCard({ tier }: { tier: PricingTier }) {
  const featured = tier.highlighted;
  return (
    <li
      className={cn(
        "relative flex flex-col rounded-2xl border p-7",
        featured
          ? "border-forest-800 bg-forest-800 text-white shadow-pop lg:-my-4 lg:py-11"
          : "border-line bg-surface shadow-card",
      )}
    >
      {featured ? (
        <span className="absolute -top-3 left-7 rounded-full bg-lime-300 px-3 py-1 text-xs font-semibold text-forest-900">
          Most popular
        </span>
      ) : null}
      <h3 className={cn("text-lg font-semibold", featured ? "text-white" : "text-ink")}>{tier.name}</h3>
      <p className={cn("mt-1.5 min-h-12 text-[15px] leading-6", featured ? "text-forest-100" : "text-muted")}>
        {tier.description}
      </p>
      <p className="mt-6 flex items-baseline gap-2">
        <span className={cn("text-4xl font-semibold tracking-tight", featured ? "text-white" : "text-ink")}>
          {tier.price}
        </span>
        <span className={cn("text-sm", featured ? "text-forest-200" : "text-muted")}>{tier.period}</span>
      </p>
      <Link
        href={ROUTES.register}
        className={cn(
          buttonVariants({ variant: featured ? "accent" : "secondary", size: "lg", block: true }),
          "mt-7",
        )}
      >
        {tier.cta}
      </Link>
      <ul className="mt-8 space-y-3.5 text-[15px]">
        {tier.features.map((f) => (
          <li key={f} className="flex gap-3">
            <Check
              className={cn("mt-0.5 size-4.5 shrink-0", featured ? "text-lime-300" : "text-teal-600")}
              strokeWidth={2.5}
              aria-hidden="true"
            />
            <span className={featured ? "text-forest-50" : "text-ink-soft"}>{f}</span>
          </li>
        ))}
      </ul>
    </li>
  );
}
