import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { ChainStatus } from "@/api/types";
import { ChainStatusBadge } from "./chain-status-badge";

const LABELS: Record<ChainStatus, string> = {
  NOT_SUBMITTED: "Queued for Cardano",
  PENDING: "Confirming on Cardano",
  CONFIRMED: "Confirmed on Cardano",
  FAILED: "Cardano record failed",
};

describe("ChainStatusBadge", () => {
  it.each(Object.entries(LABELS))("shows %s as reported", (status, label) => {
    render(<ChainStatusBadge status={status as ChainStatus} />);
    expect(screen.getByText(label)).toBeInTheDocument();
  });

  it("calls only CONFIRMED confirmed", () => {
    for (const status of Object.keys(LABELS) as ChainStatus[]) {
      const { container, unmount } = render(<ChainStatusBadge status={status} compact />);
      expect(/\bConfirmed\b/.test(container.textContent ?? "")).toBe(status === "CONFIRMED");
      unmount();
    }
  });
});
