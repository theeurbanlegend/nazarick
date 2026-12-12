import { CircleCheck } from "lucide-react";
import { BRAND } from "@/lib/constants";
import { CustomerCardPreview } from "./customer-card-preview";

const POINTS = [
  "Customers join with a QR scan. No app, no wallet.",
  "Points follow your rules, so staff can't over-award.",
  "See exactly who comes back, and how often.",
];

export function AuthBrandPanel() {
  return (
    <aside className="relative hidden overflow-hidden bg-forest-800 lg:flex lg:flex-col lg:justify-between lg:p-12 xl:p-16">
      <div
        className="pointer-events-none absolute -right-32 -top-32 size-[30rem] rounded-full border-[48px] border-forest-700/60"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute -bottom-40 -left-24 size-[26rem] rounded-full bg-teal-600/20 blur-3xl"
        aria-hidden="true"
      />

      <div className="relative">
        <p className="text-[13px] font-semibold uppercase tracking-[0.14em] text-lime-300">
          {BRAND.tagline}
        </p>
        <h2 className="mt-4 max-w-md text-[2.1rem] font-semibold leading-[1.15] text-white">
          The loyalty card your customers never forget at home.
        </h2>
        <ul className="mt-8 space-y-3.5">
          {POINTS.map((p) => (
            <li key={p} className="flex gap-3 text-[15px] text-forest-100">
              <CircleCheck className="mt-0.5 size-4.5 shrink-0 text-lime-300" aria-hidden="true" />
              {p}
            </li>
          ))}
        </ul>
      </div>

      <div className="relative mt-12 flex flex-col items-start gap-3">
        <p className="text-xs font-medium text-forest-200">What your customers see</p>
        <CustomerCardPreview />
      </div>
    </aside>
  );
}
