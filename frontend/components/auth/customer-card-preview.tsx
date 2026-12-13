import { DecorativeQr } from "@/components/ui/decorative-qr";
import { LogoMark } from "@/components/ui/logo-mark";
import { ProgressBar } from "@/components/ui/progress-bar";

/** What a customer sees on their phone: illustrative, for the auth brand panel. */
export function CustomerCardPreview() {
  return (
    <div aria-hidden="true" className="w-full max-w-sm rounded-2xl bg-surface p-5 text-ink shadow-pop">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <LogoMark className="size-7" />
          <div>
            <p className="text-sm font-semibold">Aura Cuts Barbershop</p>
            <p className="text-[11px] text-muted">The Loyalty Club</p>
          </div>
        </div>
        <span className="rounded-full bg-lime-200 px-2 py-0.5 text-[11px] font-semibold text-forest-800">
          Member
        </span>
      </div>
      <div className="mt-5 flex items-end justify-between gap-4">
        <div>
          <p className="text-xs text-muted">You have</p>
          <p className="text-4xl font-semibold tracking-tight">
            85<span className="ml-1 text-base font-medium text-muted">points</span>
          </p>
          <p className="mt-1 text-xs font-medium text-teal-700">Only 15 more until a free haircut</p>
        </div>
        <div className="rounded-lg border border-line p-1.5 text-forest-900">
          <DecorativeQr seed="JP-BRIAN-0075" className="size-16" />
        </div>
      </div>
      <ProgressBar className="mt-4" value={85} max={100} label="Progress to a free haircut" tone="teal" />
    </div>
  );
}
