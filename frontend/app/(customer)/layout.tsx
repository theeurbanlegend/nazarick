import { Logo } from "@/components/ui/logo";
import { ServiceStatusPill } from "@/components/ui/service-status";
import { BRAND } from "@/lib/constants";

/** Customer-facing pages: phone-first, no dashboard chrome. */
export default function CustomerLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-1 flex-col bg-canvas">
      <main className="mx-auto w-full max-w-md flex-1 px-4 pb-10 pt-5 sm:pt-10">{children}</main>
      <footer className="flex flex-col items-center gap-1.5 px-4 pb-8 text-center text-xs text-faint">
        <span className="inline-flex items-center gap-1.5">
          Powered by <Logo size="sm" className="scale-90" />
        </span>
        <span>{BRAND.tagline}</span>
        <ServiceStatusPill className="text-faint" />
      </footer>
    </div>
  );
}
