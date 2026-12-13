"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useApi } from "@/api/api-provider";
import type { RedeemResponse } from "@/api/types";
import { createRedeemFlow, type RedeemFlow, type RedeemFlowState, type RedeemTarget } from "@/lib/redeem-flow";
import { useSession } from "@/lib/session";

/**
 * React binding for lib/redeem-flow.ts. Polling stops when the target changes,
 * on `reset()` and on unmount, so nothing keeps running once the dialog closes.
 */
export function useRedeemFlow(target: RedeemTarget | null, onDone: (response: RedeemResponse) => void) {
  const api = useApi();
  const { token } = useSession();
  const [state, setState] = useState<RedeemFlowState>({ status: "idle" });
  const flowRef = useRef<RedeemFlow | null>(null);
  const onDoneRef = useRef(onDone);
  useEffect(() => {
    onDoneRef.current = onDone;
  }, [onDone]);

  const membershipId = target?.membershipId;
  const customerCode = target?.customerCode;
  const rewardThreshold = target?.rewardThreshold;

  useEffect(() => {
    if (!token || !membershipId || !customerCode || rewardThreshold === undefined) return;
    const flow = createRedeemFlow({
      api,
      token,
      target: { membershipId, customerCode, rewardThreshold },
      onChange: (next) => {
        setState(next);
        if (next.status === "done") onDoneRef.current(next.response);
      },
    });
    flowRef.current = flow;
    return () => {
      flow.cancel();
      flowRef.current = null;
      setState({ status: "idle" });
    };
  }, [api, token, membershipId, customerCode, rewardThreshold]);

  const redeem = useCallback(() => flowRef.current?.redeem(), []);
  const reset = useCallback(() => {
    flowRef.current?.cancel();
    setState({ status: "idle" });
  }, []);

  return { state, redeem, reset };
}
