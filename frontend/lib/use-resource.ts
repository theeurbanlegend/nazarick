"use client";

import { useCallback, useEffect, useState } from "react";
import { ApiError } from "@/api/types";
import { authErrorMessage } from "./auth-errors";

export type ResourceState<T> =
  | { status: "loading" }
  | { status: "error"; message: string; notFound: boolean }
  | { status: "ready"; data: T };

/**
 * Loads data once `loader` is available (null while the session resolves),
 * with the same loading → ready | error pattern as the Overview.
 * `refresh` reloads without going back to the skeleton (after a mutation).
 */
export function useResource<T>(loader: (() => Promise<T>) | null) {
  const [state, setState] = useState<ResourceState<T>>({ status: "loading" });
  const [retrying, setRetrying] = useState(false);

  const run = useCallback(async () => {
    if (!loader) return;
    try {
      const data = await loader();
      setState({ status: "ready", data });
    } catch (error) {
      setState({
        status: "error",
        message: authErrorMessage(error),
        notFound: error instanceof ApiError && error.code === "NOT_FOUND",
      });
    }
  }, [loader]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch on mount; state is set after the request resolves
    void run();
  }, [run]);

  const retry = useCallback(async () => {
    setRetrying(true);
    await run();
    setRetrying(false);
  }, [run]);

  return { state, retry, retrying, refresh: run };
}
