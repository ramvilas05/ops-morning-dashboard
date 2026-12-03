const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-10-05" -> "5 Oct". Parsed by hand so the browser's time zone can't shift the day. */
export function shortDate(date: string): string {
  const [, month, day] = date.split("-").map(Number);
  return `${day} ${MONTHS[(month ?? 1) - 1]}`;
}

export const rangeLabel = (r: { from: string; to: string }) =>
  `${shortDate(r.from)} – ${shortDate(r.to)}`;

export const int = (n: number) => Math.round(n).toLocaleString("en-US");

export const compact = (n: number) =>
  new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(n);

export const percent = (n: number, digits = 2) => `${n.toFixed(digits)}%`;

export function signedPercent(n: number): string {
  const rounded = Math.abs(n) < 10 ? n.toFixed(1) : n.toFixed(0);
  return `${n > 0 ? "+" : ""}${rounded}%`;
}
