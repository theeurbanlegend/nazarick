"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CirclePlus, Plus } from "lucide-react";
import { buttonVariants } from "@/components/ui/button-variants";
import { PageHeader } from "@/components/ui/page-header";
import { ROUTES } from "@/lib/constants";
import { greetingFor } from "@/lib/greeting";

export function WelcomeHeader({ businessName }: { businessName: string }) {
  const [greeting, setGreeting] = useState("Welcome back");

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the clock is read after mount, never during render
    setGreeting(greetingFor(new Date()));
  }, []);

  return (
    <PageHeader
      title={`${greeting}, ${businessName}!`}
      description="Here's how your customer loyalty programme is performing."
      actions={
        <>
          <Link href={ROUTES.earn} className={buttonVariants({ variant: "secondary", size: "md" })}>
            <CirclePlus aria-hidden="true" />
            Record visit
          </Link>
          <Link href={ROUTES.newCampaign} className={buttonVariants({ size: "md" })}>
            <Plus aria-hidden="true" />
            Create campaign
          </Link>
        </>
      }
    />
  );
}
