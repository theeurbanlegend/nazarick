"use client";

import { useCallback, useEffect, useState } from "react";
import { useApi } from "@/api/api-provider";
import type { LoyaltyEvent } from "@/api/types";
import { STORAGE_KEYS } from "./constants";
import { useSession } from "./session";

export type NotificationKind = "redeemed" | "confirming" | "failed";

export interface MerchantNotification {
  id: string;
  kind: NotificationKind;
  title: string;
  body: string;
  at: string;
}

const LOOKBACK = 40;

/** Builds the bell's items from recent GET /loyalty/events: no notification endpoint is assumed. */
function toNotifications(events: LoyaltyEvent[]): MerchantNotification[] {
  const items: MerchantNotification[] = [];
  const failed = events.filter((e) => e.chainTx.status === "FAILED");
  if (failed[0]) {
    items.push({
      id: `failed-${failed[0].id}`,
      kind: "failed",
      title: `${failed.length} Cardano record${failed.length > 1 ? "s" : ""} failed`,
      body: "We'll retry automatically. Points stay pending until recorded.",
      at: failed[0].createdAt,
    });
  }
  const confirming = events.filter((e) => e.chainTx.status === "PENDING" || e.chainTx.status === "NOT_SUBMITTED");
  if (confirming[0]) {
    items.push({
      id: `confirming-${confirming[0].id}`,
      kind: "confirming",
      title: `${confirming.length} visit${confirming.length > 1 ? "s" : ""} being recorded on Cardano`,
      body: "Points become spendable once each record is confirmed.",
      at: confirming[0].createdAt,
    });
  }
  for (const e of events) {
    if (e.type === "REDEEM") {
      items.push({
        id: e.id,
        kind: "redeemed",
        title: `${e.customerDisplayName} redeemed a reward`,
        body: `${Math.abs(e.pointsDelta)} points used`,
        at: e.createdAt,
      });
    }
  }
  return items
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 8);
}

export function useNotifications() {
  const api = useApi();
  const { token } = useSession();
  const [items, setItems] = useState<MerchantNotification[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [loadedAt, setLoadedAt] = useState(0);
  const [readAt, setReadAt] = useState(0);

  const load = useCallback(async () => {
    if (!token) return;
    setStatus("loading");
    try {
      const page = await api.listEvents(token, { limit: LOOKBACK });
      setItems(toNotifications(page.items));
      setLoadedAt(Date.now());
      setReadAt(Number(window.localStorage.getItem(STORAGE_KEYS.readNotifications) ?? 0));
      setStatus("ready");
    } catch {
      setStatus("error");
    }
  }, [api, token]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch on mount
    void load();
  }, [load]);

  const markAllRead = useCallback(() => {
    const now = Date.now();
    window.localStorage.setItem(STORAGE_KEYS.readNotifications, String(now));
    setReadAt(now);
  }, []);

  const unread = items.filter((n) => Date.parse(n.at) > readAt).length;
  return { items, status, loadedAt, readAt, unread, markAllRead, reload: load };
}
