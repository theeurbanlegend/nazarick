"use client";

import Link from "next/link";
import { Bell, BellOff } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Spinner } from "@/components/ui/spinner";
import { ROUTES } from "@/lib/constants";
import { useNotifications } from "@/lib/use-notifications";
import { NotificationItem } from "./notification-item";

export function NotificationsMenu() {
  const { items, status, loadedAt, readAt, unread, markAllRead, reload } = useNotifications();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className="relative flex size-10 items-center justify-center rounded-lg text-ink-soft transition-colors hover:bg-forest-50 hover:text-forest-800 data-[state=open]:bg-forest-50"
        aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
      >
        <Bell className="size-5" />
        {unread ? (
          <span className="absolute right-1.5 top-1.5 flex min-w-4 items-center justify-center rounded-full bg-teal-600 px-1 text-[10px] font-semibold leading-4 text-white ring-2 ring-surface">
            {unread}
          </span>
        ) : null}
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-[min(22rem,calc(100vw-1.5rem))] p-0">
        <div className="flex items-center justify-between px-4 py-3">
          <p className="text-sm font-semibold text-ink">Notifications</p>
          {unread ? (
            <button
              type="button"
              onClick={markAllRead}
              className="rounded-md px-1.5 py-0.5 text-xs font-medium text-teal-700 hover:bg-teal-50"
            >
              Mark all as read
            </button>
          ) : null}
        </div>
        <DropdownMenuSeparator className="mx-0 my-0" />
        <div className="max-h-[22rem] overflow-y-auto p-1.5">
          {status === "loading" ? (
            <div className="flex justify-center py-8 text-forest-800">
              <Spinner label="Loading notifications" />
            </div>
          ) : status === "error" ? (
            <div className="px-3 py-6 text-center text-sm text-muted">
              Couldn&apos;t load notifications.{" "}
              <button type="button" onClick={() => void reload()} className="font-medium text-teal-700 hover:underline">
                Try again
              </button>
            </div>
          ) : items.length === 0 ? (
            <div className="flex flex-col items-center px-3 py-8 text-center">
              <BellOff className="size-5 text-faint" aria-hidden="true" />
              <p className="mt-2 text-sm font-medium text-ink">You&apos;re all caught up</p>
              <p className="text-xs text-muted">Redemptions and Cardano updates will show here.</p>
            </div>
          ) : (
            items.map((item) => (
              <DropdownMenuItem key={item.id} asChild className="items-start px-2.5 py-2.5">
                <Link href={ROUTES.transactions}>
                  <NotificationItem item={item} unread={Date.parse(item.at) > readAt} now={loadedAt} />
                </Link>
              </DropdownMenuItem>
            ))
          )}
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
