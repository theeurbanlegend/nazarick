import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { buttonVariants } from "@/components/ui/button-variants";
import { Container } from "@/components/ui/container";
import { LogoMark } from "@/components/ui/logo-mark";
import { BRAND, ROUTES } from "@/lib/constants";

export function CtaBand() {
  return (
    <section aria-labelledby="cta-heading" className="py-20 sm:py-24">
      <Container>
        <div className="relative overflow-hidden rounded-3xl bg-lime-300 px-6 py-14 text-center sm:px-12 sm:py-16">
          <LogoMark
            inverse
            className="pointer-events-none absolute -bottom-10 -left-10 size-48 rotate-12 opacity-15"
          />
          <LogoMark
            inverse
            className="pointer-events-none absolute -right-8 -top-12 size-40 -rotate-12 opacity-15"
          />
          <h2
            id="cta-heading"
            className="relative text-3xl font-semibold tracking-tight text-forest-900 sm:text-[2.75rem] sm:leading-tight"
          >
            {BRAND.tagline}
          </h2>
          <p className="relative mx-auto mt-4 max-w-xl text-base leading-7 text-forest-800 sm:text-lg">
            Set up your first loyalty campaign today. It&apos;s free, and your regulars will notice.
          </p>
          <div className="relative mt-8 flex flex-col justify-center gap-3 sm:flex-row">
            <Link href={ROUTES.register} className={buttonVariants({ size: "lg" })}>
              Start for free
              <ArrowRight aria-hidden="true" />
            </Link>
            <Link
              href={ROUTES.login}
              className={buttonVariants({
                size: "lg",
                variant: "ghost",
                className: "text-forest-900 hover:bg-forest-900/10 hover:text-forest-900",
              })}
            >
              I already have an account
            </Link>
          </div>
        </div>
      </Container>
    </section>
  );
}
