interface Day {
  day: string;
  earned: number;
  redeemed: number;
}

export function PreviewBarChart({ data }: { data: ReadonlyArray<Day> }) {
  const max = Math.max(...data.map((d) => d.earned));
  return (
    <div className="rounded-lg border border-line bg-surface p-3.5">
      <div className="flex items-center justify-between">
        <p className="text-xs font-semibold text-ink">Loyalty activity</p>
        <div className="flex items-center gap-3 text-[10.5px] text-muted">
          <span className="inline-flex items-center gap-1">
            <span className="size-2 rounded-sm bg-forest-800" /> Earned
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="size-2 rounded-sm bg-lime-300" /> Redeemed
          </span>
        </div>
      </div>
      <div className="mt-3 flex h-28 items-end gap-2" aria-hidden="true">
        {data.map((d) => (
          <div key={d.day} className="flex flex-1 flex-col items-center gap-1.5">
            <div className="flex h-24 w-full items-end justify-center gap-0.5">
              <div
                className="w-1/2 max-w-3 rounded-t-[3px] bg-forest-800"
                style={{ height: `${(d.earned / max) * 100}%` }}
              />
              <div
                className="w-1/2 max-w-3 rounded-t-[3px] bg-lime-300"
                style={{ height: `${Math.max((d.redeemed / max) * 100, d.redeemed ? 4 : 0)}%` }}
              />
            </div>
            <span className="text-[10px] text-faint">{d.day}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
