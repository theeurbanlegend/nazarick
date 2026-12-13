import { MapPin } from "lucide-react";
import type { PublicCampaign } from "@/lib/loyalty-service";
import { MerchantAvatar } from "../dashboard/shell/merchant-avatar";

/** Business logo, name and location at the top of the customer pages. */
export function BusinessHeader({ data }: { data: PublicCampaign }) {
  const name = data.business?.name ?? "Your local business";
  return (
    <header className="flex items-center gap-3">
      <MerchantAvatar name={name} logoUrl={data.business?.logoUrl} className="size-12 rounded-xl text-base" />
      <div className="min-w-0">
        <p className="truncate text-base font-semibold text-ink">{name}</p>
        {data.business?.location ? (
          <p className="flex items-center gap-1 truncate text-[13px] text-muted">
            <MapPin className="size-3.5 shrink-0 text-faint" aria-hidden="true" />
            {data.business.location}
          </p>
        ) : null}
      </div>
    </header>
  );
}
