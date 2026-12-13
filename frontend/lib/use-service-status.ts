"use client";

import { useEffect, useSyncExternalStore } from "react";
import type { Api } from "@/api/api";
import { useApi } from "@/api/api-provider";

/**
 * Whether the backend is reachable, shared by every indicator on the page.
 * The regular ping also keeps a host that sleeps when idle awake while
 * someone has the app open.
 */
export type ServiceStatus = "checking" | "normal" | "waking" | "degraded" | "down";

const PING_EVERY_MS = 4 * 60_000;
const RETRY_AFTER_MS = 15_000;
const SLOW_AFTER_MS = 4_000;

let status: ServiceStatus = "checking";
let users = 0;
let timer: ReturnType<typeof setTimeout> | null = null;
let inFlight = false;
const listeners = new Set<() => void>();

function set(next: ServiceStatus) {
  if (next === status) return;
  status = next;
  listeners.forEach((listener) => listener());
}

async function ping(api: Api) {
  if (inFlight) return;
  inFlight = true;
  if (timer) clearTimeout(timer);
  const slow = setTimeout(() => {
    if (status !== "normal" && status !== "degraded") set("waking");
  }, SLOW_AFTER_MS);
  let next = PING_EVERY_MS;
  try {
    const health = await api.getHealth();
    set(health.chainProvider === "UP" ? "normal" : "degraded");
  } catch {
    set("down");
    next = RETRY_AFTER_MS;
  } finally {
    clearTimeout(slow);
    inFlight = false;
    if (users > 0) timer = setTimeout(() => void ping(api), next);
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useServiceStatus(): ServiceStatus {
  const api = useApi();
  useEffect(() => {
    users += 1;
    if (users === 1) void ping(api);
    const onVisible = () => {
      if (document.visibilityState === "visible") void ping(api);
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      users -= 1;
      if (users === 0 && timer) {
        clearTimeout(timer);
        timer = null;
      }
    };
  }, [api]);
  return useSyncExternalStore(
    subscribe,
    () => status,
    () => "checking" as ServiceStatus,
  );
}
