import type { ReactNode } from "react";
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Api } from "@/api/api";
import { ApiProvider } from "@/api/api-provider";
import { ApiError, type TokenHolding } from "@/api/types";
import { STORAGE_KEYS } from "@/lib/constants";
import { formatDateTime } from "@/lib/format";
import { VerifyScreen } from "./verify-screen";

vi.mock("next/navigation", () => ({
  useParams: () => ({ membershipId: "mem_demo_2" }),
  useSearchParams: () => new URLSearchParams("campaign=cmp_demo_loyalty_club"),
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const holding: TokenHolding = {
  membershipId: "mem_demo_2",
  network: "preprod",
  policyId: "b9ae840e75f762e1b73b5ffc2b9d53644ef79098310ffd45a94be2e0",
  assetName: "415552412d4c4337",
  quantity: 8,
  membershipToken: true,
  positionAddress: "addr_test1zq9example",
  utxoRef: "9f2c5b1e0a7d4c3b8e6f1a2d3c4b5a69788776655443322110ffeeddccbbaa99#3",
  explorerUrl: "https://preprod.cardanoscan.io/tokenPolicy/b9ae840e75f762e1b73b5ffc2b9d53644ef79098310ffd45a94be2e0",
  confirmedBalance: 8,
  matchesLedger: true,
  asOf: "2026-12-13T09:15:00.000Z",
};

function renderWith(getTokenHolding: Api["getTokenHolding"]) {
  const api = { getTokenHolding } as unknown as Api;
  return render(
    <ApiProvider api={api}>
      <VerifyScreen />
    </ApiProvider>,
  );
}

beforeEach(() => window.localStorage.setItem(STORAGE_KEYS.customerToken, "cust-token"));

describe("Verify on Cardano", () => {
  it("shows the token holding from the API", async () => {
    const get = vi.fn().mockResolvedValue(holding);
    renderWith(get);
    expect(await screen.findByTestId("holding-quantity")).toHaveTextContent("8");
    expect(get).toHaveBeenCalledWith("cust-token", "mem_demo_2");
    expect(screen.getByText(holding.policyId)).toBeInTheDocument();
    expect(screen.getByText(holding.assetName)).toBeInTheDocument();
    expect(screen.getByText(holding.utxoRef)).toBeInTheDocument();
    const link = screen.getByRole("link", { name: /view on cardano explorer/i });
    expect(link).toHaveAttribute("href", holding.explorerUrl);
    expect(link).toHaveAttribute("target", "_blank");
    expect(screen.getByText(`Last checked ${formatDateTime(holding.asOf)}`)).toBeInTheDocument();
    expect(screen.getByText("Matches your balance")).toBeInTheDocument();
    expect(screen.queryByText(/still being recorded/)).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /back to my card/i })).toHaveAttribute("href", "/rewards/cmp_demo_loyalty_club");
  });

  it("says the balance is still updating when it doesn't match the ledger", async () => {
    renderWith(vi.fn().mockResolvedValue({ ...holding, quantity: 30, confirmedBalance: 40, matchesLedger: false }));
    expect(await screen.findByText("Updating: your latest points are still being recorded")).toBeInTheDocument();
    expect(screen.queryByText("Matches your balance")).not.toBeInTheDocument();
  });

  it("omits the explorer link when the network has none", async () => {
    renderWith(vi.fn().mockResolvedValue({ ...holding, network: "devnet", explorerUrl: null }));
    expect(await screen.findByTestId("holding-quantity")).toHaveTextContent("8");
    expect(screen.queryByRole("link", { name: /view on cardano explorer/i })).not.toBeInTheDocument();
    expect(screen.getByText(holding.utxoRef)).toBeInTheDocument();
    expect(screen.getByText("No public explorer is available for this network.")).toBeInTheDocument();
  });

  it("shows the next-batch empty state on 404", async () => {
    renderWith(vi.fn().mockRejectedValue(new ApiError("NOT_FOUND", "Not found", 404)));
    expect(await screen.findByText("Your points will appear on Cardano with the next batch.")).toBeInTheDocument();
    expect(screen.getByText(/waiting to be included in a Cardano batch/)).toBeInTheDocument();
  });

  it("shows an error with retry for other failures", async () => {
    renderWith(vi.fn().mockRejectedValue(new ApiError("INTERNAL", "Something went wrong on our side.", 500)));
    expect(await screen.findByText("We couldn't check Cardano")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /try again|retry/i })).toBeInTheDocument();
  });

  it("asks the customer to open their card when this device has no token", async () => {
    window.localStorage.removeItem(STORAGE_KEYS.customerToken);
    const get = vi.fn();
    renderWith(get);
    expect(await screen.findByText("Open your loyalty card first")).toBeInTheDocument();
    expect(get).not.toHaveBeenCalled();
  });
});
