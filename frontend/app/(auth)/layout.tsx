import { ServiceStatusPill } from "@/components/ui/service-status";
import Link from "next/link";
import { AuthBrandPanel } from "@/components/auth/auth-brand-panel";
import { RedirectIfAuthenticated } from "@/components/auth/redirect-if-authenticated";
import { Logo } from "@/components/ui/logo";
import { BRAND, ROUTES } from "@/lib/constants";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh flex-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.92fr)]">
      <RedirectIfAuthenticated />
      <div className="flex flex-col px-5 py-6 sm:px-10 lg:px-14">
        <header className="flex items-center justify-between">
          <Logo />
          <Link href={ROUTES.home} className="text-sm font-medium text-muted hover:text-forest-800">
            Back to site
          </Link>
        </header>
        <main className="flex flex-1 items-center justify-center py-10">
          <div className="w-full max-w-[26rem] animate-fade-up">{children}</div>
        </main>
        <footer className="text-center text-xs text-faint lg:text-left">
          © {BRAND.copyrightYear} {BRAND.name} · {BRAND.contactEmail}
          <ServiceStatusPill className="ml-3 text-faint" />
        </footer>
      </div>
      <AuthBrandPanel />
    </div>
  );
}
