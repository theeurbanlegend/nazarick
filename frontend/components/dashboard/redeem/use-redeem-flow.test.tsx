import type { ReactNode } from "react";
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Api } from "@/api/api";
import { ApiProvider } from "@/api/api-provider";
import { ApiError } from "@/api/types";
import { useRedeemFlow } from "./use-redeem-flow";

vi.mock("@/lib/session", () => ({ useSession: () => ({ token: "merchant-token" }) }));

const target = { membershipId: "mem_1", customerCode: "JP-AB12", rewardThreshold: 100 };

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("useRedeemFlow", () => {
  it("stops polling when the dialog unmounts", async () => {
    const api = {
      redeemReward: vi.fn().mockRejectedValue(
        new ApiError("POINTS_CONFIRMING", "Confirming", 409, { spendable: 90, pending: 10, required: 100, retryAfterSeconds: 30 }),
      ),
      lookupCustomer: vi.fn().mockResolvedValue({ customer: {}, memberships: [] }),
    } as unknown as Api;
    const wrapper = ({ children }: { children: ReactNode }) => <ApiProvider api={api}>{children}</ApiProvider>;
    const onDone = vi.fn();
    const { result, unmount } = renderHook(() => useRedeemFlow(target, onDone), { wrapper });

    act(() => result.current.redeem());
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(result.current.state.status).toBe("recording");
    await act(() => vi.advanceTimersByTimeAsync(5_000));
    expect(api.lookupCustomer).toHaveBeenCalledTimes(1);

    unmount();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(api.lookupCustomer).toHaveBeenCalledTimes(1);
    expect(onDone).not.toHaveBeenCalled();
  });

  it("reports success through onDone and does not poll", async () => {
    const response = { event: { pointsDelta: -100 } };
    const api = { redeemReward: vi.fn().mockResolvedValue(response), lookupCustomer: vi.fn() } as unknown as Api;
    const wrapper = ({ children }: { children: ReactNode }) => <ApiProvider api={api}>{children}</ApiProvider>;
    const onDone = vi.fn();
    const { result } = renderHook(() => useRedeemFlow(target, onDone), { wrapper });
    act(() => result.current.redeem());
    await act(() => vi.advanceTimersByTimeAsync(30_000));
    expect(onDone).toHaveBeenCalledWith(response);
    expect(api.lookupCustomer).not.toHaveBeenCalled();
  });
});
