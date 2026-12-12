"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/cn";

interface SheetProps {
  open: boolean;
  onClose: () => void;
  label: string;
  side?: "left" | "right";
  className?: string;
  children: ReactNode;
}

/** Modal side panel: locks scroll, closes on Escape or backdrop, restores focus. */
export function Sheet({ open, onClose, label, side = "left", className, children }: SheetProps) {
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const previousFocus = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    panelRef.current?.querySelector<HTMLElement>("[data-autofocus]")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKey);
      previousFocus?.focus();
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label={label}>
      <button
        type="button"
        tabIndex={-1}
        aria-label="Close"
        onClick={onClose}
        className="absolute inset-0 bg-forest-950/40 backdrop-blur-[2px] animate-fade-in"
      />
      <div
        ref={panelRef}
        className={cn(
          "absolute inset-y-0 flex w-[min(20rem,86vw)] flex-col bg-surface shadow-pop",
          side === "left" ? "left-0 animate-slide-in-left" : "right-0 animate-slide-in-right",
          className,
        )}
      >
        <button
          type="button"
          data-autofocus
          onClick={onClose}
          aria-label={`Close ${label.toLowerCase()}`}
          className="absolute right-3 top-3.5 z-10 flex size-9 items-center justify-center rounded-lg text-ink-soft hover:bg-forest-50"
        >
          <X className="size-5" />
        </button>
        {children}
      </div>
    </div>
  );
}
