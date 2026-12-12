import { Badge } from "@/components/ui/badge";
import { LogoMark } from "@/components/ui/logo-mark";
import { PreviewBarChart } from "./preview-bar-chart";
import { PREVIEW } from "./preview-data";
import { PreviewEarnCard } from "./preview-earn-card";
import { PreviewMetric } from "./preview-metric";
import { PreviewRedeemChip } from "./preview-redeem-chip";

/**
 * A coded (not screenshot) preview of the merchant dashboard for the hero.
 * Decorative: the figures are illustrative, so it's hidden from assistive tech
 * and summarised by the figure caption instead.
 */
export function ProductPreview() {
  return (
    <figure className="relative mx-auto w-full max-w-xl lg:max-w-none">
      <figcaption className="sr-only">
        Preview of the JiraniPoints merchant dashboard for Aura Cuts Barbershop: customers,
        points issued, returning-customer rate, a weekly activity chart, and Brian Mwangi earning
        10 points towards a free haircut.
      </figcaption>

      {/* soft backdrop */}
      <div
        className="absolute -inset-x-6 -inset-y-8 -z-10 rounded-[2rem] bg-[radial-gradient(60%_60%_at_60%_40%,var(--color-lime-200),transparent_70%)] opacity-70"
        aria-hidden="true"
      />

      <div aria-hidden="true" className="relative">
        <div className="overflow-hidden rounded-2xl border border-line bg-subtle shadow-pop">
          <div className="flex items-center justify-between gap-3 border-b border-line bg-surface px-4 py-3">
            <div className="flex items-center gap-2.5">
              <LogoMark className="size-6" />
              <div>
                <p className="text-xs font-semibold text-ink">{PREVIEW.business}</p>
                <p className="text-[10.5px] text-muted">Good morning! Here&apos;s this week.</p>
              </div>
            </div>
            <Badge tone="success">
              <span className="size-1.5 rounded-full bg-success-600" />
              {PREVIEW.campaign}
            </Badge>
          </div>

          <div className="space-y-3 p-4">
            <div className="grid grid-cols-3 gap-2.5">
              {PREVIEW.metrics.map((m) => (
                <PreviewMetric key={m.label} {...m} />
              ))}
            </div>
            <PreviewBarChart data={PREVIEW.week} />
            <div className="h-24 sm:h-28" />
          </div>
        </div>

        <div className="absolute -bottom-14 left-3 sm:-left-6 lg:-left-10">
          <PreviewEarnCard {...PREVIEW.earn} />
        </div>
        <div className="absolute -right-2 -top-14 hidden sm:block lg:-right-6">
          <PreviewRedeemChip customer="David Kamau" reward="Free haircut" />
        </div>
      </div>
    </figure>
  );
}
