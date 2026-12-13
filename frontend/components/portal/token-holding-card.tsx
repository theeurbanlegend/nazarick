import { CircleCheck, ExternalLink, Hourglass, ShieldCheck } from "lucide-react";
import type { TokenHolding } from "@/api/types";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button-variants";
import { formatDateTime, formatNumber } from "@/lib/format";

/**
 * A membership's points token on Cardano, in plain words first and the
 * technical details underneath. Display only: the page fetches the holding.
 */
export function TokenHoldingCard({ holding }: { holding: TokenHolding }) {
  const network = holding.network === "mainnet" ? "Cardano" : `Cardano ${holding.network} (test network)`;
  return (
    <div className="space-y-4">
      <section
        aria-labelledby="onchain-heading"
        className="relative overflow-hidden rounded-3xl bg-forest-800 p-6 text-white shadow-pop"
      >
        <p id="onchain-heading" className="text-sm font-medium text-forest-100">
          Points held on Cardano
        </p>
        <p className="mt-2 text-[2.75rem] font-semibold leading-none tracking-[-0.04em] tabular-nums" data-testid="holding-quantity">
          {formatNumber(holding.quantity)}
          <span className="ml-2 text-base font-medium text-forest-100">points</span>
        </p>
        <div className="mt-4">
          {holding.matchesLedger ? (
            <Badge tone="success" size="md">
              <CircleCheck aria-hidden="true" />
              Matches your balance
            </Badge>
          ) : (
            <Badge tone="warning" size="md" className="whitespace-normal text-left">
              <Hourglass aria-hidden="true" />
              Updating: your latest points are still being recorded
            </Badge>
          )}
        </div>
        <p className="mt-4 text-[13px] text-forest-100">
          Last checked {formatDateTime(holding.asOf)}
        </p>
      </section>

      <section aria-labelledby="what-heading" className="rounded-2xl border border-line bg-surface p-5 shadow-card">
        <h2 id="what-heading" className="flex items-center gap-1.5 text-sm font-semibold text-ink">
          <ShieldCheck className="size-4 text-teal-600" aria-hidden="true" />
          What this means
        </h2>
        <p className="mt-2 text-sm text-ink-soft">
          Your points are kept as a token on Cardano, a public record that nobody can quietly change. New points are added
          in batches, so the newest ones can take a little while to appear here. Your name and number are never on
          Cardano.
        </p>
      </section>

      <section aria-labelledby="position-heading" className="rounded-2xl border border-line bg-surface p-5 shadow-card">
        <h2 id="position-heading" className="text-sm font-semibold text-ink">
          On-chain position
        </h2>
        <p className="mt-1 break-all font-mono text-xs text-ink-soft" title={holding.positionAddress}>
          {holding.utxoRef}
        </p>
        {holding.explorerUrl ? (
          <a
            href={holding.explorerUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={buttonVariants({ variant: "secondary", size: "sm", className: "mt-3" })}
          >
            <ExternalLink aria-hidden="true" />
            View on Cardano explorer
          </a>
        ) : (
          <p className="mt-3 text-xs text-muted">No public explorer is available for this network.</p>
        )}
      </section>

      <details className="group rounded-2xl border border-line bg-surface p-5 shadow-card">
        <summary className="cursor-pointer text-sm font-semibold text-ink marker:text-muted">Token details</summary>
        <dl className="mt-3 space-y-3 text-sm">
          <div>
            <dt className="text-muted">Policy ID</dt>
            <dd className="break-all font-mono text-xs text-ink">{holding.policyId}</dd>
          </div>
          <div>
            <dt className="text-muted">Asset name</dt>
            <dd className="break-all font-mono text-xs text-ink">{holding.assetName}</dd>
          </div>
          <div>
            <dt className="text-muted">Position address</dt>
            <dd className="break-all font-mono text-xs text-ink">{holding.positionAddress}</dd>
          </div>
          <div>
            <dt className="text-muted">Network</dt>
            <dd className="text-ink">{network}</dd>
          </div>
        </dl>
      </details>
    </div>
  );
}
