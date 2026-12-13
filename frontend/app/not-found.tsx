import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { buttonVariants } from "@/components/ui/button-variants";
import { Logo } from "@/components/ui/logo";
import { ROUTES } from "@/lib/constants";

export default function NotFound() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center px-6 py-24 text-center">
      <Logo />
      <p className="mt-12 font-mono text-sm font-medium text-teal-700">404</p>
      <h1 className="mt-2 text-3xl font-semibold tracking-tight text-ink">We couldn&apos;t find that page</h1>
      <p className="mt-3 max-w-md text-muted">
        The link may be out of date, or the page may have moved. Let&apos;s get you back on track.
      </p>
      <Link href={ROUTES.home} className={buttonVariants({ className: "mt-8" })}>
        <ArrowLeft aria-hidden="true" />
        Back to home
      </Link>
    </main>
  );
}
