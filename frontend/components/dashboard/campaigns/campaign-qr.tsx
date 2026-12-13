"use client";

import { useId } from "react";
import { Download } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { useOrigin } from "@/lib/use-origin";
import { CopyJoinCode } from "../overview/copy-join-code";

interface CampaignQrProps {
  campaignName: string;
  joinCode: string;
  joinUrl: string;
  className?: string;
}

/** Scannable join QR (encodes the full join link), with copy and download. */
export function CampaignQr({ campaignName, joinCode, joinUrl, className }: CampaignQrProps) {
  const origin = useOrigin();
  const id = useId();
  const link = origin ? new URL(joinUrl, origin).toString() : joinUrl;

  function download() {
    const svg = document.getElementById(id);
    if (!svg) return;
    const markup = new XMLSerializer().serializeToString(svg);
    const blob = new Blob([`<?xml version="1.0" encoding="UTF-8"?>\n${markup}`], { type: "image/svg+xml" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${joinCode}-qr.svg`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className={cn("flex flex-col items-center gap-4", className)}>
      <div className="rounded-xl border border-line bg-white p-4 shadow-card">
        {origin ? (
          <QRCodeSVG
            id={id}
            value={link}
            size={176}
            level="M"
            marginSize={1}
            fgColor="#123c32"
            bgColor="#ffffff"
            title={`QR code to join ${campaignName}`}
          />
        ) : (
          <div className="size-[176px] animate-pulse rounded-md bg-forest-50" aria-hidden="true" />
        )}
      </div>
      <p className="max-w-56 text-center text-[13px] leading-5 text-muted">
        Customers scan this at the counter to join <span className="font-medium text-ink-soft">{campaignName}</span>.
      </p>
      <div className="w-full space-y-2.5">
        <CopyJoinCode code={joinCode} url={joinUrl} />
        <Button variant="secondary" size="sm" block onClick={download} disabled={!origin}>
          <Download aria-hidden="true" />
          Download QR code
        </Button>
      </div>
    </div>
  );
}
