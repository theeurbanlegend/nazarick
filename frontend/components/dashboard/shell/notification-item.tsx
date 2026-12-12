import { CircleAlert, Gift, Loader } from "lucide-react";
import { cn } from "@/lib/cn";
import { formatRelative } from "@/lib/format";
import type { MerchantNotification } from "@/lib/use-notifications";

const KIND = {
  redeemed: { Icon: Gift, tone: "bg-lime-200 text-forest-800" },
  confirming: { Icon: Loader, tone: "bg-warning-50 text-warning-700" },
  failed: { Icon: CircleAlert, tone: "bg-danger-50 text-danger-700" },
} as const;

interface NotificationItemProps {
  item: MerchantNotification;
  unread: boolean;
  now: number;
}

export function NotificationItem({ item, unread, now }: NotificationItemProps) {
  const { Icon, tone } = KIND[item.kind];
  return (
    <div className="flex items-start gap-3">
      <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-lg", tone)}>
        <Icon className="size-4" aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[13px] font-medium leading-5 text-ink">{item.title}</span>
        <span className="block text-xs leading-5 text-muted">{item.body}</span>
        <span className="block text-[11px] text-faint">{formatRelative(item.at, now)}</span>
      </span>
      {unread ? (
        <span className="mt-1.5 size-2 shrink-0 rounded-full bg-teal-600">
          <span className="sr-only">Unread</span>
        </span>
      ) : null}
    </div>
  );
}
