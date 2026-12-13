"use client";

import { useState } from "react";
import { toast } from "sonner";
import type { CampaignRecord } from "@/api/loyalty-model";
import type { BusinessCategory } from "@/api/types";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { authErrorMessage } from "@/lib/auth-errors";
import { updateCampaign } from "@/lib/merchant-store";
import { useSession } from "@/lib/session";
import { validateAll } from "@/lib/validation";
import { InfoFields, RewardFields, RewardImageField, RulesFields } from "./campaign-fields";
import {
  focusFirstError,
  INFO_RULES,
  REWARD_RULES,
  RULES_RULES,
  toRules,
  validateRules,
  valuesFromRecord,
  type FieldErrors,
  type InfoValues,
  type RewardValues,
  type RulesValues,
} from "./campaign-form";

const PREFIX = "edit";

interface CampaignEditSheetProps {
  campaign: CampaignRecord | null;
  /** Members lock the earning rate and threshold (as the API does). */
  members: number;
  onClose: () => void;
  onSaved: () => void | Promise<void>;
}

/** Mount with a `key` per campaign so the form starts from its current values. */
export function CampaignEditSheet({ campaign, members, onClose, onSaved }: CampaignEditSheetProps) {
  return (
    <Sheet open={campaign !== null} onClose={onClose} label="Edit campaign" side="right" className="w-[min(36rem,100vw)]">
      {campaign ? <EditForm campaign={campaign} members={members} onClose={onClose} onSaved={onSaved} /> : null}
    </Sheet>
  );
}

function EditForm({ campaign, members, onClose, onSaved }: Omit<CampaignEditSheetProps, "campaign"> & { campaign: CampaignRecord }) {
  const { business } = useSession();
  const initial = valuesFromRecord(campaign);
  const [info, setInfo] = useState<InfoValues>(initial.info);
  const [rules, setRules] = useState<RulesValues>(initial.rules);
  const [reward, setReward] = useState<RewardValues>(initial.reward);
  const [image, setImage] = useState<string | null>(campaign.reward.imageDataUrl);
  const [imageError, setImageError] = useState<string | null>(null);
  const [errors, setErrors] = useState<FieldErrors<InfoValues & RulesValues & RewardValues>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const locked = members > 0;

  function clear(key: string) {
    setErrors((e) => ({ ...e, [key]: undefined }));
  }

  async function save() {
    const all = {
      ...validateAll(info, INFO_RULES),
      ...validateRules(rules, (v) => validateAll(v, RULES_RULES)),
      ...validateAll(reward, REWARD_RULES),
    };
    setErrors(all);
    if (Object.keys(all).length || imageError) return focusFirstError(PREFIX, all);
    if (!business) return;

    setSaving(true);
    setFormError(null);
    try {
      await updateCampaign(business.id, campaign.id, {
        name: info.name.trim(),
        description: info.description.trim(),
        category: info.category as BusinessCategory,
        terms: info.terms.trim() || null,
        rules: toRules(rules),
        reward: { name: reward.rewardName.trim(), description: reward.rewardDescription.trim(), imageDataUrl: image },
        rewardThreshold: Number(reward.threshold),
      });
      await onSaved();
      toast.success("Campaign updated", { description: `${info.name.trim()} has been saved.` });
      onClose();
    } catch (error) {
      setFormError(authErrorMessage(error));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
      className="flex min-h-0 flex-1 flex-col"
    >
      <div className="border-b border-line px-5 py-4 pr-14 sm:px-6">
        <h2 className="text-lg font-semibold text-ink">Edit campaign</h2>
        <p className="mt-0.5 truncate text-[13px] text-muted">{campaign.name}</p>
      </div>

      <div className="min-h-0 flex-1 space-y-8 overflow-y-auto px-5 py-5 sm:px-6">
        {formError ? <Alert tone="danger" title="We couldn't save your changes">{formError}</Alert> : null}

        <fieldset className="space-y-4">
          <legend className="mb-4 text-sm font-semibold text-ink">Campaign information</legend>
          <InfoFields
            prefix={PREFIX}
            values={info}
            errors={errors}
            onChange={(k, v) => {
              setInfo((s) => ({ ...s, [k]: v }));
              clear(k);
            }}
            onBlur={() => {}}
          />
        </fieldset>

        <fieldset className="space-y-4">
          <legend className="mb-4 text-sm font-semibold text-ink">Earning rules</legend>
          {locked ? (
            <Alert tone="info" title="Earning rate is locked">
              {members} {members === 1 ? "customer has" : "customers have"} joined, so points per visit, points per
              amount and the reward threshold stay as they are. This keeps existing balances fair.
            </Alert>
          ) : null}
          <RulesFields
            prefix={PREFIX}
            values={rules}
            errors={errors}
            rateLocked={locked}
            onChange={(k, v) => {
              setRules((s) => ({ ...s, [k]: v }));
              clear(k);
            }}
            onBlur={() => {}}
          />
        </fieldset>

        <fieldset className="space-y-4">
          <legend className="mb-4 text-sm font-semibold text-ink">Reward</legend>
          <RewardFields
            prefix={PREFIX}
            values={reward}
            errors={errors}
            thresholdLocked={locked}
            onChange={(k, v) => {
              setReward((s) => ({ ...s, [k]: v }));
              clear(k);
            }}
            onBlur={() => {}}
            image={<RewardImageField value={image} error={imageError} onChange={setImage} onError={setImageError} />}
          />
        </fieldset>
      </div>

      <div className="flex justify-end gap-2.5 border-t border-line px-5 py-4 sm:px-6">
        <Button variant="secondary" onClick={onClose} disabled={saving}>
          Cancel
        </Button>
        <Button type="submit" loading={saving} loadingText="Saving…">
          Save changes
        </Button>
      </div>
    </form>
  );
}
