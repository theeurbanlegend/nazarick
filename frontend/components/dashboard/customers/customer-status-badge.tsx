import type { CustomerStatus } from "@/lib/loyalty-derive";
import { Badge } from "@/components/ui/badge";

export function CustomerStatusBadge({ status }: { status: CustomerStatus }) {
  return status === "ACTIVE" ? (
    <Badge tone="success">
      <span className="size-1.5 rounded-full bg-current" aria-hidden="true" />
      Active
    </Badge>
  ) : (
    <Badge tone="neutral">
      <span className="size-1.5 rounded-full bg-current" aria-hidden="true" />
      Inactive
    </Badge>
  );
}
