"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/cn";

interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: ReactNode;
  /** Buttons, right-aligned (stacked on small screens). */
  footer?: ReactNode;
  /** Ignore Escape and backdrop clicks (e.g. while saving). */
  dismissible?: boolean;
  className?: string;
  children?: ReactNode;
}

/** Centred modal for confirmations: locks scroll, closes on Escape or backdrop, restores focus. */
export function Dialog({ open, onClose, title, description, footer, dismissible = true, className, children }: DialogProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    if (!open) return;
    const previousFocus = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const panel = panelRef.current;
    (panel?.querySelector<HTMLElement>("[data-autofocus]") ?? panel)?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && dismissible) onClose();
      if (e.key !== "Tab" || !panel) return;
      // Keep focus inside the dialog.
      const items = [...panel.querySelectorAll<HTMLElement>("button:not([disabled]), a[href], input, select, textarea")];
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKey);
      previousFocus?.focus();
    };
  }, [open, onClose, dismissible]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center p-4 sm:items-center">
      <button
        type="button"
        tabIndex={-1}
        aria-label="Close"
        onClick={() => dismissible && onClose()}
        className="absolute inset-0 bg-forest-950/40 backdrop-blur-[2px] animate-fade-in"
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
        tabIndex={-1}
        className={cn(
          "relative w-full max-w-md rounded-2xl border border-line bg-surface shadow-pop outline-none animate-fade-up",
          className,
        )}
      >
        {dismissible ? (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="absolute right-3 top-3 flex size-9 items-center justify-center rounded-lg text-ink-soft hover:bg-forest-50"
          >
            <X className="size-5" />
          </button>
        ) : null}
        <div className="space-y-1 p-5 pr-14 sm:p-6 sm:pr-14">
          <h2 id={titleId} className="text-lg font-semibold tracking-[-0.01em] text-ink">
            {title}
          </h2>
          {description ? (
            <div id={descriptionId} className="text-sm text-muted">
              {description}
            </div>
          ) : null}
        </div>
        {children ? <div className="px-5 pb-2 sm:px-6">{children}</div> : null}
        {footer ? (
          <div className="flex flex-col-reverse gap-2 p-5 sm:flex-row sm:justify-end sm:p-6">{footer}</div>
        ) : null}
      </div>
    </div>
  );
}
