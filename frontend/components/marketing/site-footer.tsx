import { ServiceStatusPill } from "@/components/ui/service-status";
import { Mail, MapPin } from "lucide-react";
import { Container } from "@/components/ui/container";
import { Logo } from "@/components/ui/logo";
import { BRAND, ROUTES } from "@/lib/constants";
import { FooterColumn } from "./footer-column";
import { NAV_LINKS } from "./nav-links";

const ACCOUNT_LINKS = [
  { label: "Create an account", href: ROUTES.register },
  { label: "Log in", href: ROUTES.login },
  { label: "Reset your password", href: ROUTES.forgotPassword },
];

export function SiteFooter() {
  return (
    <footer className="border-t border-line bg-surface">
      <Container className="grid gap-12 py-14 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1.2fr]">
        <div className="max-w-xs">
          <Logo />
          <p className="mt-4 text-[15px] leading-6 text-muted">
            Digital loyalty for small businesses in Kenya and across Africa. {BRAND.tagline}
          </p>
        </div>
        <FooterColumn title="Product" links={NAV_LINKS} />
        <FooterColumn title="Account" links={ACCOUNT_LINKS} />
        <div>
          <h2 className="text-sm font-semibold text-ink">Contact</h2>
          <ul className="mt-4 space-y-3 text-[15px] text-muted">
            <li>
              <a href={`mailto:${BRAND.contactEmail}`} className="inline-flex items-center gap-2.5 hover:text-forest-800">
                <Mail className="size-4 text-faint" aria-hidden="true" />
                {BRAND.contactEmail}
              </a>
            </li>
            <li className="flex items-center gap-2.5">
              <MapPin className="size-4 text-faint" aria-hidden="true" />
              {BRAND.city}
            </li>
          </ul>
        </div>
      </Container>
      <div className="border-t border-line">
        <Container className="flex flex-col gap-2 py-6 text-sm text-faint sm:flex-row sm:items-center sm:justify-between">
          <p>
            © {BRAND.copyrightYear} {BRAND.name}. All rights reserved.
          </p>
          <ServiceStatusPill className="text-faint" />
          <p>Loyalty records secured on Cardano.</p>
        </Container>
      </div>
    </footer>
  );
}
