/**
 * Attendance upload for a period (Professional and up): the Site HR picks a day, a week, a half-month or a month,
 * downloads a sheet with one row per worker and one column per day, fills the codes (P, A, WO, CL…) and uploads it.
 * The marks go into the daily attendance, exactly as if each day had been marked on screen.
 */
import ExcelJS from "exceljs";
import type { DB } from "../db";
import { quickDate } from "../quick";
import { DAY_CODES, dayRoster, localToday, saveDay, type DayMark } from "./daily";
import { UserError } from "./monthly";
import { readSheet } from "./quick";

export const RANGE_KINDS = [
  { key: "day", label: "One day" },
  { key: "week", label: "One week (7 days)" },
  { key: "half", label: "Half a month (1-15 or 16-end)" },
  { key: "month", label: "Whole month" },
] as const;
export type RangeKind = (typeof RANGE_KINDS)[number]["key"];

const iso = (d: Date) => d.toISOString().slice(0, 10);
const addDays = (day: string, n: number) => iso(new Date(Date.parse(`${day}T00:00:00Z`) + n * 86400000));

/** The days a period covers, from the picked start day, never past today. */
export function rangeDays(kind: RangeKind, start: string, today = localToday()): string[] {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start)) throw new UserError("Pick the first day.");
  const [y, m, d] = start.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const mm = String(m).padStart(2, "0");
  let from = start, to = start;
  if (kind === "week") to = addDays(start, 6);
  if (kind === "half") { from = d <= 15 ? `${y}-${mm}-01` : `${y}-${mm}-16`; to = d <= 15 ? `${y}-${mm}-15` : `${y}-${mm}-${last}`; }
  if (kind === "month") { from = `${y}-${mm}-01`; to = `${y}-${mm}-${last}`; }
  if (from > today) throw new UserError("You cannot upload attendance for days still to come.");
  if (to > today) to = today;
  const out: string[] = [];
  for (let x = from; x <= to; x = addDays(x, 1)) out.push(x);
  return out;
}
const label = (day: string) => `${day.slice(8, 10)}-${day.slice(5, 7)}-${day.slice(0, 4)}`;
const MEANING: Record<string, string> = {
  P: "Present", A: "Absent", WO: "Weekly off", PH: "Paid holiday", CL: "Casual leave", SL: "Sick leave", EL: "Earned leave",
  ML: "Maternity leave", PL: "Paternity leave", LOP: "Leave without pay", HD: "Half day",
};

/** The sheet: every worker placed at the site on any of the days, with the marks already there. */
export async function rangeTemplateXlsx(db: DB, tenantId: number, siteId: number, days: string[], siteIds?: number[] | null): Promise<Buffer> {
  const rosters = await Promise.all(days.map((d) => dayRoster(db, tenantId, siteId, d, siteIds)));
  const workers = new Map<string, string>();
  for (const r of rosters) for (const w of r.rows) workers.set(w.code, w.name);
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Attendance");
  ws.addRow(["Employee ID", "Name", ...days.map(label)]);
  ws.getRow(1).font = { bold: true };
  for (const [code, name] of [...workers.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    ws.addRow([code, name, ...rosters.map((r) => {
      const w = r.rows.find((x) => x.code === code);
      return w ? w.mark ?? (r.isWeeklyOff ? "WO" : "") : "-";
    })]);
  }
  ws.columns.forEach((c, i) => { c.width = i === 0 ? 14 : i === 1 ? 24 : 11; });
  ws.views = [{ state: "frozen", xSplit: 2, ySplit: 1 }];
  const help = wb.addWorksheet("Codes");
  help.addRow(["Code", "Meaning"]);
  for (const c of DAY_CODES) help.addRow([c, MEANING[c]]);
  help.addRow(["-", "Not placed at the site that day (leave as it is)"]);
  help.addRow(["(blank)", "Not marked yet (nothing changes)"]);
  return Buffer.from((await wb.xlsx.writeBuffer()) as ArrayBuffer);
}

/** Reads the filled sheet and saves every day. Checks everything first: a wrong code or worker saves nothing. */
export async function importRange(db: DB, tenantId: number, userId: number, siteId: number, fileName: string, bytes: Uint8Array, siteIds?: number[] | null) {
  const rows = await readSheet(fileName, bytes);
  if (!rows.length) throw new UserError("The sheet has no rows.");
  const dayCols = Object.keys(rows[0]).map((h) => ({ h, day: quickDate(h) })).filter((x) => x.day && x.day !== "invalid");
  if (!dayCols.length) throw new UserError("No day columns found. Use the downloaded sheet (headers like 01-12-2026).");
  const today = localToday();
  const errors: string[] = [];
  const perDay = new Map<string, DayMark[]>();
  for (const { h, day } of dayCols) {
    if (day > today) { errors.push(`${label(day)} is still to come.`); continue; }
    const roster = await dayRoster(db, tenantId, siteId, day, siteIds);
    if (roster.closed) { errors.push(`${label(day)}: the month is ${roster.monthStatus}; ask your admin to reopen it.`); continue; }
    const marks: DayMark[] = [];
    perDay.set(day, marks);
    const byCode = new Map(roster.rows.map((w) => [w.code.toUpperCase(), w.placementId]));
    rows.forEach((r, i) => {
      const emp = String(r["Employee ID"] ?? "").trim().toUpperCase();
      const raw = String(r[h] ?? "").trim().toUpperCase();
      if (!emp || !raw || raw === "-") return;
      if (!(DAY_CODES as readonly string[]).includes(raw)) { errors.push(`Line ${i + 2}, ${label(day)}: "${raw}" is not a code (${DAY_CODES.join(", ")}).`); return; }
      const pl = byCode.get(emp);
      if (!pl) { errors.push(`Line ${i + 2}: ${emp} is not placed at this site on ${label(day)}.`); return; }
      marks.push({ placementId: pl, code: raw });
    });
  }
  if (errors.length) return { saved: 0, days: 0, errors };
  let saved = 0;
  for (const [day, marks] of perDay) if (marks.length) saved += (await saveDay(db, tenantId, userId, siteId, day, marks, siteIds)).saved;
  return { saved, days: [...perDay.values()].filter((m) => m.length).length, errors };
}
