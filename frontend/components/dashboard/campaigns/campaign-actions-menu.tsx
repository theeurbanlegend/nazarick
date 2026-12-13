"use client";

import { useRouter } from "next/navigation";
import { Eye, Link2, MoreHorizontal, Pause, Pencil, Play, Users } from "lucide-react";
import type { CampaignRecord } from "@/api/loyalty-model";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Spinner } from "@/components/ui/spinner";
import { ROUTES } from "@/lib/constants";
import { copyJoinLink } from "../overview/copy-join-code";

interface CampaignActionsMenuProps {
  campaign: CampaignRecord;
  busy: boolean;
  onEdit: () => void;
  onSetLifecycle: (lifecycle: "ACTIVE" | "PAUSED") => void;
}

export function CampaignActionsMenu({ campaign, busy, onEdit, onSetLifecycle }: CampaignActionsMenuProps) {
  const router = useRouter();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`Actions for ${campaign.name}`}
        disabled={busy}
        className="flex size-9 items-center justify-center rounded-lg text-ink-soft transition-colors hover:bg-forest-50 hover:text-forest-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 disabled:opacity-60"
      >
        {busy ? <Spinner /> : <MoreHorizontal className="size-5" aria-hidden="true" />}
      </DropdownMenuTrigger>
      <DropdownMenuContent className="min-w-52">
        <DropdownMenuItem onSelect={() => router.push(ROUTES.campaign(campaign.id))}>
          <Eye aria-hidden="true" />
          View details
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={onEdit}>
          <Pencil aria-hidden="true" />
          Edit campaign
        </DropdownMenuItem>
        {campaign.lifecycle === "ACTIVE" ? (
          <DropdownMenuItem onSelect={() => onSetLifecycle("PAUSED")}>
            <Pause aria-hidden="true" />
            Pause campaign
          </DropdownMenuItem>
        ) : null}
        {campaign.lifecycle === "PAUSED" ? (
          <DropdownMenuItem onSelect={() => onSetLifecycle("ACTIVE")}>
            <Play aria-hidden="true" />
            Resume campaign
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => void copyJoinLink(campaign.joinUrl)}>
          <Link2 aria-hidden="true" />
          Copy join link
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => router.push(ROUTES.campaignCustomers(campaign.id))}>
          <Users aria-hidden="true" />
          View customers
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
