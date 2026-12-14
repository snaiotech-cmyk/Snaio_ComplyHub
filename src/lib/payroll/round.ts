/**
 * Rounding helpers that match the Zoho Creator v19 app (Python Decimal ROUND_HALF_UP).
 * Plain Math.round(x * 100) / 100 gets 1.005 wrong, so we shift with exponent notation.
 */
export function round(x: number, places = 2): number {
  if (!Number.isFinite(x)) return 0;
  const sign = x < 0 ? -1 : 1;
  const abs = Math.abs(x);
  const shifted = Math.round(Number(`${abs}e${places}`));
  const out = Number(`${shifted}e-${places}`);
  return sign * out === 0 ? 0 : sign * out;
}

export const r2 = (x: number) => round(x, 2);
export const r1 = (x: number) => round(x, 1);
export const r0 = (x: number) => round(x, 0);

export function sum(values: number[]): number {
  return values.reduce((a, b) => a + b, 0);
}
