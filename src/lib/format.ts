import { MONTHS } from "./seeds";

export const PRODUCT = process.env.PRODUCT_NAME || "ComplyHub";

export function inr(n: number | null | undefined, decimals = 2) {
  return (n ?? 0).toLocaleString("en-IN", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}
export function int(n: number | null | undefined) {
  return (n ?? 0).toLocaleString("en-IN", { maximumFractionDigits: 0 });
}
/** 2026-12-31 -> 31-Dec-2026 */
export function dmy(iso: string | null | undefined) {
  if (!iso) return "";
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${d}-${MONTHS[Number(m) - 1].slice(0, 3)}-${y}`;
}
export function monthLabel(y: number, m: number, short = false) {
  return `${short ? MONTHS[m - 1].slice(0, 3) : MONTHS[m - 1]} ${y}`;
}
export function qs(params: Record<string, string | number | undefined | null>) {
  const u = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== "") u.set(k, String(v));
  const s = u.toString();
  return s ? `?${s}` : "";
}
