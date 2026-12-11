"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ChartNoAxesColumnIncreasing, Gift, LogOut, MapPin, Megaphone, Sparkles, Users } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Container } from "@/components/ui/container";
import { Logo } from "@/components/ui/logo";
import { BUSINESS_CATEGORIES, ROUTES } from "@/lib/constants";
import { greetingFor } from "@/lib/greeting";
import { useSession } from "@/lib/session";

const COMING_UP = [
  { Icon: Megaphone, label: "Campaigns", body: "Create earning rules and rewards, and print your join QR code." },
  { Icon: Sparkles, label: "Earn points", body: "Scan a customer's code and record a qualifying purchase." },
  { Icon: Gift, label: "Redeem rewards", body: "Hand over rewards in one tap, exactly once." },
  { Icon: Users, label: "Customers", body: "See balances, visits and progress for every member." },
  { Icon: ChartNoAxesColumnIncreasing, label: "Analytics", body: "Know whether your programme brings people back." },
];

/** Interim signed-in home until the full merchant dashboard lands. */
export function DashboardPreviewShell() {
  const { business, ownerName, user, signOut } = useSession();
  const router = useRouter();
  const [greeting, setGreeting] = useState("Welcome");

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- clock must be read on the client after render
    setGreeting(greetingFor(new Date()));
  }, []);

  const category = BUSINESS_CATEGORIES.find((c) => c.value === business?.category)?.label;
  const name = business?.name ?? ownerName ?? user?.email;

  function handleSignOut() {
    signOut();
    toast.success("You've been signed out");
    router.push(ROUTES.login);
  }

  return (
    <div className="flex flex-1 flex-col">
      <header className="border-b border-line bg-surface">
        <Container className="flex h-16 items-center justify-between">
          <Logo href={ROUTES.dashboard} />
          <Button variant="ghost" size="sm" onClick={handleSignOut}>
            <LogOut aria-hidden="true" />
            Sign out
          </Button>
        </Container>
      </header>

      <main className="flex-1 py-10 sm:py-14">
        <Container className="max-w-4xl space-y-8">
          <div className="space-y-2 animate-fade-up">
            <h1 className="text-3xl font-semibold tracking-tight text-ink">
              {greeting}, {name}!
            </h1>
            <p className="text-muted">
              {ownerName ? `Signed in as ${ownerName}. ` : ""}Your account is set up and ready.
            </p>
          </div>

          {business ? (
            <Card className="flex flex-col gap-4 p-6 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-lg font-semibold text-ink">{business.name}</p>
                <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
                  {category ? <span>{category}</span> : null}
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="size-3.5" aria-hidden="true" />
                    {business.location}
                  </span>
                </p>
              </div>
              <Badge tone={business.status === "ACTIVE" ? "success" : "danger"} size="md">
                {business.status === "ACTIVE" ? "Active" : "Suspended"}
              </Badge>
            </Card>
          ) : null}

          <Card className="p-6 sm:p-8">
            <h2 className="text-lg font-semibold text-ink">Your merchant tools are on the way</h2>
            <p className="mt-1 text-sm text-muted">
              The full dashboard is being built next. Here&apos;s what you&apos;ll be able to do.
            </p>
            <ul className="mt-6 grid gap-4 sm:grid-cols-2">
              {COMING_UP.map(({ Icon, label, body }) => (
                <li key={label} className="flex gap-3">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-forest-50 text-forest-800">
                    <Icon className="size-4" aria-hidden="true" />
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-ink">{label}</p>
                    <p className="text-[13px] leading-5 text-muted">{body}</p>
                  </div>
                </li>
              ))}
            </ul>
          </Card>
        </Container>
      </main>
    </div>
  );
}
