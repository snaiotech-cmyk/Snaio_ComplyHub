import fs from "node:fs";
import path from "node:path";
import Papa from "papaparse";

export const FIX = path.resolve(__dirname, "../fixtures");

export function readCsv(name: string): Record<string, string>[] {
  const text = fs.readFileSync(path.join(FIX, name), "utf8");
  return Papa.parse<Record<string, string>>(text, { header: true, skipEmptyLines: true }).data;
}

export function readText(name: string): string {
  return fs.readFileSync(path.join(FIX, name), "utf8");
}

export const bool = (v: string | undefined) => (v ?? "").trim().toLowerCase() === "true";
export const num = (v: string | undefined) => (v == null || v.trim() === "" ? 0 : Number(v));

const MON: Record<string, number> = { Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5, Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11 };
/** "01-Apr-2025" -> Date (UTC) */
export function dmy(s: string): Date {
  const [d, m, y] = s.split("-");
  return new Date(Date.UTC(Number(y), MON[m], Number(d)));
}
