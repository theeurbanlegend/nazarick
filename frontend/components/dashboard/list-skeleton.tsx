import type { ReactNode } from "react";
import { Skeleton } from "@/components/ui/skeleton";

/** Loading layout for list pages: the real header, four metric cards and a table. */
export function ListSkeleton({ header, label, rows = 6 }: { header?: ReactNode; label: string; rows?: number }) {
  return (
    <div className="space-y-6">
      {header}
      <div role="status" aria-label={label} className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }, (_, i) => (
            <div key={i} className="space-y-4 rounded-xl border border-line bg-surface p-5">
              <Skeleton className="h-4 w-28" />
              <Skeleton className="h-8 w-20" />
              <Skeleton className="h-4 w-36" />
            </div>
          ))}
        </div>
        <div className="space-y-3 rounded-xl border border-line bg-surface p-6">
          <div className="flex flex-wrap gap-2">
            <Skeleton className="h-9 w-20 rounded-full" />
            <Skeleton className="h-9 w-24 rounded-full" />
            <Skeleton className="h-9 w-24 rounded-full" />
          </div>
          {Array.from({ length: rows }, (_, i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </div>
      </div>
    </div>
  );
}
