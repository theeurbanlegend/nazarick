"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { toast } from "sonner";

/** Copies a campaign's full join link and confirms with a toast. Returns whether it worked. */
export async function copyJoinLink(url: string): Promise<boolean> {
  const link = new URL(url, window.location.origin).toString();
  try {
    await navigator.clipboard.writeText(link);
    toast.success("Join link copied", { description: link });
    return true;
  } catch {
    toast.error("Couldn't copy automatically", { description: link });
    return false;
  }
}

/** Join code with a copy button (copies the full join link). */
export function CopyJoinCode({ code, url }: { code: string; url: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    if (await copyJoinLink(url)) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    }
  }

  return (
    <div className="flex items-center justify-between gap-3 rounded-lg border border-dashed border-line-strong bg-canvas px-3 py-2">
      <div className="min-w-0">
        <p className="text-xs text-muted">Join code</p>
        <p className="font-mono text-sm font-semibold tracking-wide text-ink">{code}</p>
      </div>
      <button
        type="button"
        onClick={() => void copy()}
        className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium text-teal-700 transition-colors hover:bg-teal-50"
      >
        {copied ? <Check className="size-3.5" aria-hidden="true" /> : <Copy className="size-3.5" aria-hidden="true" />}
        {copied ? "Copied" : "Copy link"}
      </button>
    </div>
  );
}
