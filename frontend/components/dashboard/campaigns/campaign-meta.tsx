import type { CampaignLifecycle, CampaignRules } from "@/api/loyalty-model";
import type { BusinessCategory } from "@/api/types";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { BUSINESS_CATEGORIES } from "@/lib/constants";
import { formatKes, formatNumber } from "@/lib/format";

export const LIFECYCLE: Record<CampaignLifecycle, { label: string; tone: BadgeTone }> = {
  ACTIVE: { label: "Active", tone: "success" },
  PAUSED: { label: "Paused", tone: "warning" },
  COMPLETED: { label: "Completed", tone: "neutral" },
};

export function CampaignStatusBadge({ lifecycle, size }: { lifecycle: CampaignLifecycle; size?: "sm" | "md" }) {
  const { label, tone } = LIFECYCLE[lifecycle];
  return (
    <Badge tone={tone} size={size}>
      <span className="size-1.5 rounded-full bg-current" aria-hidden="true" />
      {label}
    </Badge>
  );
}

export function categoryLabel(category: BusinessCategory): string {
  return BUSINESS_CATEGORIES.find((c) => c.value === category)?.label ?? category;
}

/** One line per earning rule, e.g. "10 points per qualifying visit". */
export function ruleLines(rules: CampaignRules): string[] {
  const lines: string[] = [];
  if (rules.pointsPerVisit) {
    lines.push(`${formatNumber(rules.pointsPerVisit)} ${rules.pointsPerVisit === 1 ? "point" : "points"} per qualifying visit`);
  }
  if (rules.kesPerPoint) lines.push(`1 point for every ${formatKes(rules.kesPerPoint)} spent`);
  if (rules.minPurchaseKes) lines.push(`Minimum purchase ${formatKes(rules.minPurchaseKes)}`);
  if (rules.welcomeBonus) lines.push(`${formatNumber(rules.welcomeBonus)} bonus points on joining`);
  return lines;
}

/** Short form for lists: "10 pts per visit" or "1 pt per KSh 50". */
export function ruleShort(rules: CampaignRules): string {
  const parts: string[] = [];
  if (rules.pointsPerVisit) parts.push(`${formatNumber(rules.pointsPerVisit)} pts per visit`);
  if (rules.kesPerPoint) parts.push(`1 pt per ${formatKes(rules.kesPerPoint)}`);
  return parts.join(" + ") || "No earning rule";
}
