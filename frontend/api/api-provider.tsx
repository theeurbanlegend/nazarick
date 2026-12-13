"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { env } from "@/lib/env";
import type { Api } from "./api";
import { createHttpApi } from "./http-api";
import { createMockApi } from "./mock-api";

const ApiContext = createContext<Api | null>(null);

export function ApiProvider({ api, children }: { api?: Api; children: ReactNode }) {
  const [value] = useState<Api>(
    () =>
      api ?? (env.apiMode === "http" ? createHttpApi(env.apiBaseUrl) : createMockApi()),
  );
  return <ApiContext.Provider value={value}>{children}</ApiContext.Provider>;
}

export function useApi(): Api {
  const api = useContext(ApiContext);
  if (!api) throw new Error("useApi must be used inside <ApiProvider>.");
  return api;
}
