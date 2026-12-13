"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useApi } from "@/api/api-provider";
import type { AuthResponse, Business, User } from "@/api/types";
import { ApiError } from "@/api/types";
import { STORAGE_KEYS } from "./constants";

type SessionStatus = "loading" | "authenticated" | "anonymous";

interface StoredSession {
  token: string;
}

interface SessionState {
  status: SessionStatus;
  token: string | null;
  user: User | null;
  business: Business | null;
  /** Kept on this device only: the API has no owner-name field. */
  ownerName: string | null;
}

interface SessionContextValue extends SessionState {
  signIn: (auth: AuthResponse, options: { remember: boolean; ownerName?: string }) => void;
  signOut: () => void;
  setBusiness: (business: Business) => void;
  /** Saves the owner's name on this device (the API has no owner-name field). */
  setOwnerName: (name: string) => void;
}

const SessionContext = createContext<SessionContextValue | null>(null);

const INITIAL: SessionState = {
  status: "loading",
  token: null,
  user: null,
  business: null,
  ownerName: null,
};

function readStoredSession(): StoredSession | null {
  for (const store of [window.localStorage, window.sessionStorage]) {
    const raw = store.getItem(STORAGE_KEYS.session);
    if (!raw) continue;
    try {
      const parsed = JSON.parse(raw) as StoredSession;
      if (parsed?.token) return parsed;
    } catch {
      store.removeItem(STORAGE_KEYS.session);
    }
  }
  return null;
}

function clearStoredSession() {
  window.localStorage.removeItem(STORAGE_KEYS.session);
  window.sessionStorage.removeItem(STORAGE_KEYS.session);
}

function readOwnerNames(): Record<string, string> {
  try {
    return JSON.parse(window.localStorage.getItem(STORAGE_KEYS.ownerNames) ?? "{}");
  } catch {
    return {};
  }
}

function ownerNameFor(userId: string): string | null {
  return readOwnerNames()[userId] ?? null;
}

function rememberOwnerName(userId: string, name: string) {
  const names = readOwnerNames();
  names[userId] = name;
  window.localStorage.setItem(STORAGE_KEYS.ownerNames, JSON.stringify(names));
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const api = useApi();
  const [state, setState] = useState<SessionState>(INITIAL);

  // Restore a saved session once on load (GET /auth/me).
  useEffect(() => {
    let cancelled = false;
    const stored = readStoredSession();
    if (!stored) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time hydration from browser storage
      setState({ ...INITIAL, status: "anonymous" });
      return;
    }
    api
      .me(stored.token)
      .then(({ user, business }) => {
        if (cancelled) return;
        setState({
          status: "authenticated",
          token: stored.token,
          user,
          business,
          ownerName: ownerNameFor(user.id),
        });
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        // Only drop the saved token when the server rejected it.
        if (error instanceof ApiError && error.code === "UNAUTHENTICATED") clearStoredSession();
        setState({ ...INITIAL, status: "anonymous" });
      });
    return () => {
      cancelled = true;
    };
  }, [api]);

  const signIn = useCallback<SessionContextValue["signIn"]>((auth, { remember, ownerName }) => {
    clearStoredSession();
    const store = remember ? window.localStorage : window.sessionStorage;
    store.setItem(STORAGE_KEYS.session, JSON.stringify({ token: auth.token } satisfies StoredSession));
    if (ownerName) rememberOwnerName(auth.user.id, ownerName);
    setState({
      status: "authenticated",
      token: auth.token,
      user: auth.user,
      business: auth.business,
      ownerName: ownerName ?? ownerNameFor(auth.user.id),
    });
  }, []);

  const signOut = useCallback(() => {
    clearStoredSession();
    setState({ ...INITIAL, status: "anonymous" });
  }, []);

  const setBusiness = useCallback((business: Business) => {
    setState((s) => ({ ...s, business }));
  }, []);

  const setOwnerName = useCallback((name: string) => {
    setState((s) => {
      if (s.user) rememberOwnerName(s.user.id, name);
      return { ...s, ownerName: name };
    });
  }, []);

  const value = useMemo(
    () => ({ ...state, signIn, signOut, setBusiness, setOwnerName }),
    [state, signIn, signOut, setBusiness, setOwnerName],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionContextValue {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error("useSession must be used inside <SessionProvider>.");
  return ctx;
}
