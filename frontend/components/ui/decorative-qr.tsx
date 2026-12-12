import { cn } from "@/lib/cn";

const SIZE = 21;

/** Deterministic pseudo-random bits from a seed string (no Math.random at render). */
function cells(seed: string): boolean[] {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  const out: boolean[] = [];
  for (let i = 0; i < SIZE * SIZE; i++) {
    h ^= h << 13;
    h ^= h >>> 17;
    h ^= h << 5;
    out.push((h >>> 0) % 100 < 46);
  }
  return out;
}

function inFinder(x: number, y: number) {
  const near = (a: number) => a < 8 || a >= SIZE - 8;
  return near(x) && near(y) && !(x >= SIZE - 8 && y >= SIZE - 8);
}

/**
 * QR-like illustration for marketing previews only. It is NOT scannable;
 * real customer codes (Stage 3) are generated from the API's customer code.
 */
export function DecorativeQr({ seed, className }: { seed: string; className?: string }) {
  const bits = cells(seed);
  const finders = [
    [0, 0],
    [SIZE - 7, 0],
    [0, SIZE - 7],
  ];
  return (
    <svg viewBox={`0 0 ${SIZE} ${SIZE}`} className={cn("size-24", className)} aria-hidden="true" shapeRendering="crispEdges">
      {bits.map((on, i) => {
        const x = i % SIZE;
        const y = Math.floor(i / SIZE);
        if (!on || inFinder(x, y)) return null;
        return <rect key={i} x={x} y={y} width="1" height="1" fill="currentColor" />;
      })}
      {finders.map(([x, y]) => (
        <g key={`${x}-${y}`} fill="currentColor">
          <path fillRule="evenodd" d={`M${x} ${y}h7v7h-7z M${x + 1} ${y + 1}v5h5v-5z`} />
          <rect x={x + 2} y={y + 2} width="3" height="3" />
        </g>
      ))}
    </svg>
  );
}
