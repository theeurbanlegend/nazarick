"use client";

import { useSyncExternalStore } from "react";

const noop = () => () => {};

/** The page origin (e.g. https://app.example.com), or "" during server rendering. */
export function useOrigin(): string {
  return useSyncExternalStore(
    noop,
    () => window.location.origin,
    () => "",
  );
}
