import type { ReactNode } from "react";
import { Pencil } from "lucide-react";
import type { CampaignRules } from "@/api/loyalty-model";
import type { BusinessCategory } from "@/api/types";
import { formatNumber } from "@/lib/format";
import type { InfoValues, RewardValues } from "./campaign-form";
import { categoryLabel, ruleLines } from "./campaign-meta";

function Section({ title, step, onEdit, children }: { title: string; step: number; onEdit: (step: number) => void; children: ReactNode }) {
  return (
    <section className="rounded-xl border border-line">
      <div className="flex items-center justify-between gap-3 border-b border-line bg-canvas px-4 py-2.5">
        <h3 className="text-sm font-semibold text-ink">{title}</h3>
        <button
          type="button"
          onClick={() => onEdit(step)}
          className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[13px] font-medium text-teal-700 hover:bg-teal-50"
        >
          <Pencil className="size-3.5" aria-hidden="true" />
          Edit<span className="sr-only"> {title.toLowerCase()}</span>
        </button>
      </div>
      <div className="p-4">{children}</div>
    </section>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid gap-0.5 py-2 sm:grid-cols-[11rem_1fr] sm:gap-4">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="whitespace-pre-line break-words text-sm text-ink">{children}</dd>
    </div>
  );
}

interface CampaignReviewProps {
  info: InfoValues;
  rules: CampaignRules;
  reward: RewardValues;
  image: string | null;
  onEdit: (step: number) => void;
}

export function CampaignReview({ info, rules, reward, image, onEdit }: CampaignReviewProps) {
  return (
    <div className="space-y-4">
      <Section title="Campaign summary" step={0} onEdit={onEdit}>
        <dl className="divide-y divide-line">
          <Row label="Name">{info.name.trim()}</Row>
          <Row label="Description">{info.description.trim()}</Row>
          <Row label="Category">{info.category ? categoryLabel(info.category as BusinessCategory) : "—"}</Row>
          <Row label="Terms">{info.terms.trim() || <span className="text-muted">None</span>}</Row>
        </dl>
      </Section>
      <Section title="Earning rules" step={1} onEdit={onEdit}>
        <ul className="space-y-1.5 text-sm text-ink">
          {ruleLines(rules).map((line) => (
            <li key={line} className="flex gap-2">
              <span className="mt-2 size-1.5 shrink-0 rounded-full bg-teal-600" aria-hidden="true" />
              {line}
            </li>
          ))}
        </ul>
      </Section>
      <Section title="Reward" step={2} onEdit={onEdit}>
        <div className="flex gap-4">
          {image ? (
            // eslint-disable-next-line @next/next/no-img-element -- local data URL preview
            <img src={image} alt="" className="size-20 shrink-0 rounded-lg object-cover" />
          ) : null}
          <dl className="min-w-0 flex-1 divide-y divide-line">
            <Row label="Reward">{reward.rewardName.trim()}</Row>
            {reward.rewardDescription.trim() ? <Row label="Description">{reward.rewardDescription.trim()}</Row> : null}
            <Row label="Points to redeem">{formatNumber(Number(reward.threshold))} points</Row>
          </dl>
        </div>
      </Section>
    </div>
  );
}
