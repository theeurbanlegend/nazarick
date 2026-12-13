import { Sparkles } from "lucide-react";
import { DEMO_ACCOUNT } from "@/lib/constants";

/** Shown in mock mode only, so judges and teammates can sign in instantly. */
export function DemoAccountHint({ onUse }: { onUse: () => void }) {
  return (
    <div className="flex items-center gap-3 rounded-lg border border-dashed border-teal-600/35 bg-teal-50/60 px-3.5 py-3">
      <Sparkles className="size-4 shrink-0 text-teal-700" aria-hidden="true" />
      <p className="min-w-0 flex-1 text-[13px] leading-5 text-ink-soft">
        <span className="font-medium text-ink">Demo mode.</span> Try{" "}
        <span className="font-mono text-[12px]">{DEMO_ACCOUNT.email}</span>
      </p>
      <button
        type="button"
        onClick={onUse}
        className="shrink-0 rounded-md px-2 py-1 text-[13px] font-semibold text-teal-700 hover:bg-teal-100"
      >
        Fill in
      </button>
    </div>
  );
}
