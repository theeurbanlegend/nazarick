import { CloudOff, RotateCw } from "lucide-react";
import { cn } from "@/lib/cn";
import { Button } from "./button";

interface ErrorStateProps {
  title?: string;
  message: string;
  onRetry: () => void;
  retrying?: boolean;
  className?: string;
}

export function ErrorState({
  title = "We couldn't load this",
  message,
  onRetry,
  retrying,
  className,
}: ErrorStateProps) {
  return (
    <div
      role="alert"
      className={cn(
        "flex flex-col items-center rounded-xl border border-danger-600/15 bg-surface px-6 py-12 text-center shadow-card",
        className,
      )}
    >
      <span className="flex size-12 items-center justify-center rounded-xl bg-danger-50 text-danger-700">
        <CloudOff className="size-5" aria-hidden="true" />
      </span>
      <h2 className="mt-4 text-base font-semibold text-ink">{title}</h2>
      <p className="mt-1.5 max-w-sm text-sm leading-6 text-muted">{message}</p>
      <Button variant="secondary" className="mt-5" onClick={onRetry} loading={retrying} loadingText="Retrying…">
        <RotateCw aria-hidden="true" />
        Try again
      </Button>
    </div>
  );
}
