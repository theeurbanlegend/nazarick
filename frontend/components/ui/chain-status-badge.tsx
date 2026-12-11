import { CircleCheck, CircleX, Clock3, Loader } from "lucide-react";
import type { ChainStatus } from "@/api/types";
import { Badge, type BadgeTone } from "./badge";

const STATUS: Record<ChainStatus, { label: string; tone: BadgeTone; Icon: typeof Clock3 }> = {
  NOT_SUBMITTED: { label: "Queued for Cardano", tone: "neutral", Icon: Clock3 },
  PENDING: { label: "Confirming on Cardano", tone: "warning", Icon: Loader },
  CONFIRMED: { label: "Confirmed on Cardano", tone: "success", Icon: CircleCheck },
  FAILED: { label: "Cardano record failed", tone: "danger", Icon: CircleX },
};

/**
 * Shows a ChainTx.status exactly as the API reports it. Never pass a status
 * the backend hasn't returned: the UI must not claim a confirmation.
 */
export function ChainStatusBadge({ status, compact }: { status: ChainStatus; compact?: boolean }) {
  const { label, tone, Icon } = STATUS[status];
  return (
    <Badge tone={tone} title={label}>
      <Icon aria-hidden="true" className={status === "PENDING" ? "animate-spin [animation-duration:2.5s]" : undefined} />
      {compact ? label.replace(/ (for|on) Cardano$/, "").replace(/^Cardano record /, "") : label}
    </Badge>
  );
}
