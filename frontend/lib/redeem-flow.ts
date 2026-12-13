import type { Api } from "@/api/api";
import { ApiError, type RedeemResponse } from "@/api/types";
import { authErrorMessage } from "./auth-errors";

/**
 * Redeem with the contract's POINTS_CONFIRMING handling (no express path):
 * - `retryAfterSeconds` <= 180: "Recording on Cardano…". Poll `lookupCustomer`
 *   every 5 s; once `balance.spendable >= rewardThreshold`, redeem again with
 *   a NEW Idempotency-Key. Give up after 5 minutes ("Still recording").
 * - longer: no polling and no automatic retry; the customer redeems next visit.
 *
 * Framework-free so it can be driven by fake timers in tests; see
 * components/dashboard/redeem/use-redeem-flow.ts for the React binding.
 */

export const POLL_INTERVAL_MS = 5_000;
export const POLL_TIMEOUT_MS = 5 * 60_000;
export const SHORT_WAIT_MAX_SECONDS = 180;

export type RedeemFlowState =
  | { status: "idle" }
  | { status: "submitting" }
  | { status: "recording"; startedAt: number; pending: number }
  | { status: "waitLater"; seconds: number | null }
  | { status: "timedOut" }
  | { status: "error"; code: string; message: string }
  | { status: "done"; response: RedeemResponse };

export interface RedeemTarget {
  membershipId: string;
  /** Used to poll `lookupCustomer`. */
  customerCode: string;
  rewardThreshold: number;
}

export interface RedeemFlowDeps {
  api: Pick<Api, "redeemReward" | "lookupCustomer">;
  token: string;
  target: RedeemTarget;
  onChange: (state: RedeemFlowState) => void;
  newKey?: () => string;
  now?: () => number;
}

export interface RedeemFlow {
  /** Starts a redemption. Ignored while one is already in progress or done. */
  redeem(): void;
  /** Stops any polling and ignores results still in flight. */
  cancel(): void;
  readonly state: RedeemFlowState;
}

export function createRedeemFlow({
  api,
  token,
  target,
  onChange,
  newKey = () => crypto.randomUUID(),
  now = () => Date.now(),
}: RedeemFlowDeps): RedeemFlow {
  let state: RedeemFlowState = { status: "idle" };
  let generation = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  // One key per user action; kept for a resend after a network error, dropped
  // once the server has answered so a later attempt is a new action.
  let key: string | null = null;
  // The 5-minute limit runs from the first POINTS_CONFIRMING of this action,
  // so an automatic retry that meets POINTS_CONFIRMING again doesn't extend it.
  let waitStartedAt: number | null = null;

  const set = (next: RedeemFlowState) => {
    state = next;
    onChange(next);
  };

  const busy = () => state.status === "submitting" || state.status === "recording";

  async function attempt(gen: number) {
    key ??= newKey();
    try {
      const response = await api.redeemReward(token, { membershipId: target.membershipId }, key);
      if (gen !== generation) return;
      key = null;
      set({ status: "done", response });
    } catch (error) {
      if (gen !== generation) return;
      if (error instanceof ApiError && error.status >= 400 && error.status < 500) key = null;
      if (error instanceof ApiError && error.code === "POINTS_CONFIRMING") {
        const wait = Number(error.details?.retryAfterSeconds);
        const pending = Number(error.details?.pending ?? 0);
        if (Number.isFinite(wait) && wait <= SHORT_WAIT_MAX_SECONDS) {
          const startedAt = (waitStartedAt ??= now());
          if (now() - startedAt >= POLL_TIMEOUT_MS) {
            set({ status: "timedOut" });
            return;
          }
          set({ status: "recording", startedAt, pending });
          schedulePoll(gen, startedAt);
        } else {
          set({ status: "waitLater", seconds: Number.isFinite(wait) ? wait : null });
        }
        return;
      }
      set({
        status: "error",
        code: error instanceof ApiError ? error.code : "UNKNOWN",
        message: authErrorMessage(error),
      });
    }
  }

  function schedulePoll(gen: number, startedAt: number) {
    timer = setTimeout(() => void poll(gen, startedAt), POLL_INTERVAL_MS);
  }

  async function poll(gen: number, startedAt: number) {
    timer = null;
    if (gen !== generation) return;
    if (now() - startedAt >= POLL_TIMEOUT_MS) {
      set({ status: "timedOut" });
      return;
    }
    try {
      const result = await api.lookupCustomer(token, target.customerCode);
      if (gen !== generation) return;
      const entry = result.memberships.find((m) => m.membership.id === target.membershipId);
      const threshold = entry?.campaign.rewardThreshold ?? target.rewardThreshold;
      if (entry && entry.membership.balance.spendable >= threshold) {
        set({ status: "submitting" });
        key = newKey(); // the retry is a new request: new Idempotency-Key
        await attempt(gen);
        return;
      }
    } catch {
      if (gen !== generation) return;
      // A failed lookup doesn't end the wait; the next poll tries again.
    }
    if (now() - startedAt >= POLL_TIMEOUT_MS) {
      set({ status: "timedOut" });
      return;
    }
    schedulePoll(gen, startedAt);
  }

  return {
    redeem() {
      if (busy() || state.status === "done") return;
      waitStartedAt = null;
      set({ status: "submitting" });
      void attempt(generation);
    },
    cancel() {
      generation += 1;
      if (timer) clearTimeout(timer);
      timer = null;
      key = null;
      waitStartedAt = null;
      if (state.status !== "done") state = { status: "idle" };
    },
    get state() {
      return state;
    },
  };
}
