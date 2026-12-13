"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronDown, ExternalLink, LogOut, Settings } from "lucide-react";
import { toast } from "sonner";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ROUTES } from "@/lib/constants";
import { useSession } from "@/lib/session";
import { MerchantAvatar } from "./merchant-avatar";

export function ProfileMenu() {
  const { business, ownerName, user, signOut } = useSession();
  const router = useRouter();
  const displayName = ownerName ?? business?.name ?? "Account";

  function handleSignOut() {
    signOut();
    toast.success("You've been signed out");
    router.push(ROUTES.login);
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className="flex items-center gap-2 rounded-lg p-1 pr-1.5 transition-colors hover:bg-forest-50 data-[state=open]:bg-forest-50"
        aria-label="Account menu"
      >
        <MerchantAvatar name={displayName} className="size-8 rounded-md" />
        <ChevronDown className="hidden size-4 text-faint sm:block" aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-64">
        <DropdownMenuLabel>
          <p className="truncate text-sm font-semibold text-ink">{displayName}</p>
          <p className="truncate text-xs text-muted">{user?.email}</p>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href={ROUTES.settings}>
            <Settings aria-hidden="true" />
            Business settings
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href={ROUTES.home}>
            <ExternalLink aria-hidden="true" />
            JiraniPoints website
          </Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={handleSignOut} className="text-danger-700 data-[highlighted]:bg-danger-50 data-[highlighted]:text-danger-700 [&_svg]:!text-danger-600">
          <LogOut aria-hidden="true" />
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
