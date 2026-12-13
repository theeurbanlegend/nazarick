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

/** "12 Dec 2026". */
export function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-KE", { day: "numeric", month: "short", year: "numeric" });
}

/** "KSh 1,500". */
export function formatKes(amount: number): string {
  return `KSh ${numberFormat.format(amount)}`;
}

/** "+254722418305" → "0722 418 305" (other formats are returned unchanged). */
export function formatPhoneKe(e164: string): string {
  const m = /^\+254(\d{3})(\d{3})(\d{3})$/.exec(e164);
  return m ? `0${m[1]} ${m[2]} ${m[3]}` : e164;
}

/**
 * A wait in plain words: "about 5 minutes" under an hour, else "about 3 hours".
 * Used for POINTS_CONFIRMING estimates (`retryAfterSeconds`).
 */
export function formatWait(seconds: number): string {
  const s = Math.max(0, seconds);
  if (s < 3600) {
    const minutes = Math.max(1, Math.round(s / 60));
    return `about ${minutes} minute${minutes === 1 ? "" : "s"}`;
  }
  const hours = Math.max(1, Math.round(s / 3600));
  return `about ${hours} hour${hours === 1 ? "" : "s"}`;
}
