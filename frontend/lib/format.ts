const numberFormat = new Intl.NumberFormat("en-KE");

export function formatNumber(n: number): string {
  return numberFormat.format(n);
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts.at(-1)![0] : "")).toUpperCase() || "?";
}

/** "just now", "12 min ago", "3 h ago", "Yesterday", "Mon", "4 Dec". `now` must come from state. */
export function formatRelative(iso: string, now: number): string {
  const t = Date.parse(iso);
  const diff = Math.max(0, now - t);
  const min = Math.floor(diff / 60_000);
  if (min < 1) return "just now";
  if (min < 60) return `${min} min ago`;
  const hours = Math.floor(min / 60);
  const sameDay = new Date(t).toDateString() === new Date(now).toDateString();
  if (sameDay) return `${hours} h ago`;
  const yesterday = new Date(now - 86_400_000).toDateString() === new Date(t).toDateString();
  if (yesterday) return "Yesterday";
  if (diff < 6 * 86_400_000) return new Date(t).toLocaleDateString("en-KE", { weekday: "short" });
  return new Date(t).toLocaleDateString("en-KE", { day: "numeric", month: "short" });
}

export function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString("en-KE", {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function weekdayShort(t: number): string {
  return new Date(t).toLocaleDateString("en-KE", { weekday: "short" });
}

export function fullDate(t: number): string {
  return new Date(t).toLocaleDateString("en-KE", { weekday: "long", day: "numeric", month: "long" });
}
