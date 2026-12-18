/**
 * Daily attendance (Professional and up): a Site HR marks each worker's day, or the employee's check-in marks
 * them present. At month end the days are added up into the month's attendance row, the same row the monthly
 * upload writes, so payroll, registers and the muster roll work exactly as before.
 */
import { and, asc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import type { DB } from "../db";
import { attendance, dailyAttendance, employees, periods, placements, sites } from "../db/schema";
import { daysInMonth } from "../attendance";
import { paidDaysOf } from "../payroll/engine";
import { CLOSED, openMonth, postLeave, runPayroll, UserError } from "./monthly";
import { monthEnd, monthStart } from "./rules";

export const DAY_CODES = ["P", "A", "WO", "PH", "CL", "SL", "EL", "ML", "PL", "LOP", "HD"] as const;
export type DayCode = (typeof DAY_CODES)[number];
export const DAY_LABELS: Record<DayCode, string> = {
  P: "Present", A: "Absent", WO: "Weekly off", PH: "Paid holiday", CL: "Casual leave", SL: "Sick leave", EL: "Earned leave",
  ML: "Maternity leave", PL: "Paternity leave", LOP: "Leave without pay", HD: "Half day",
};

/** Today in India (the app's working time zone), as YYYY-MM-DD. */
export function localToday(now = new Date()) {
  const offsetMin = Number(process.env.APP_TZ_OFFSET_MINUTES ?? 330);
  return new Date(now.getTime() + offsetMin * 60000).toISOString().slice(0, 10);
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const ymOf = (day: string) => ({ y: Number(day.slice(0, 4)), m: Number(day.slice(5, 7)) });

/** Throws when the site is not one the user may work on (null = every site). */
function assertSite(siteId: number, siteIds: number[] | null | undefined) {
  if (siteIds && !siteIds.includes(siteId)) throw new UserError("This site is not one of your sites.");
}

async function getSite(db: DB, tenantId: number, siteId: number) {
  const [s] = await db.select().from(sites).where(and(eq(sites.tenantId, tenantId), eq(sites.id, siteId)));
  if (!s) throw new UserError("Site not found.");
  return s;
}

/** Stops changes to a day whose month is approved or locked for the site. */
async function assertMonthOpen(db: DB, tenantId: number, siteId: number, y: number, m: number) {
  const [p] = await db.select({ status: periods.status }).from(periods)
    .where(and(eq(periods.tenantId, tenantId), eq(periods.siteId, siteId), eq(periods.year, y), eq(periods.month, m)));
  if (p && CLOSED.includes(p.status)) throw new UserError(`This month is ${p.status} for the site. Ask your admin to reopen it before changing attendance.`);
}

/** Workers placed at the site on a given day, with the day's mark if there is one. */
export async function dayRoster(db: DB, tenantId: number, siteId: number, day: string, siteIds?: number[] | null) {
  if (!ISO.test(day)) throw new UserError("Pick a date.");
  assertSite(siteId, siteIds);
  const site = await getSite(db, tenantId, siteId);
  const rows = await db.select({
    placementId: placements.id, code: employees.employeeCode, name: employees.name, designation: placements.designation,
    mark: dailyAttendance.code, otHours: dailyAttendance.otHours, source: dailyAttendance.source,
  }).from(placements)
    .innerJoin(employees, eq(employees.id, placements.employeeId))
    .leftJoin(dailyAttendance, and(eq(dailyAttendance.placementId, placements.id), eq(dailyAttendance.day, day)))
    .where(and(eq(placements.tenantId, tenantId), eq(placements.siteId, siteId), lte(placements.dateOfJoining, day),
      sql`(${placements.dateOfExit} is null or ${placements.dateOfExit} >= ${day})`))
    .orderBy(asc(employees.employeeCode));
  const { y, m } = ymOf(day);
  const [p] = await db.select({ status: periods.status }).from(periods)
    .where(and(eq(periods.tenantId, tenantId), eq(periods.siteId, siteId), eq(periods.year, y), eq(periods.month, m)));
  const weekday = new Date(day + "T00:00:00Z").toLocaleDateString("en-GB", { weekday: "long", timeZone: "UTC" });
  return { site, rows, closed: !!p && CLOSED.includes(p.status), monthStatus: p?.status ?? null, isWeeklyOff: weekday === site.weeklyOffDay };
}

export interface DayMark { placementId: number; code: string; otHours?: number }

/** Saves one day's marks for a site. Only workers placed at the site that day; a blank code removes the mark. */
export async function saveDay(db: DB, tenantId: number, userId: number, siteId: number, day: string, marks: DayMark[], siteIds?: number[] | null) {
  if (!ISO.test(day)) throw new UserError("Pick a date.");
  if (day > localToday()) throw new UserError("You cannot mark attendance for a future date.");
  assertSite(siteId, siteIds);
  await getSite(db, tenantId, siteId);
  const { y, m } = ymOf(day);
  await assertMonthOpen(db, tenantId, siteId, y, m);
  const roster = await dayRoster(db, tenantId, siteId, day, siteIds);
  const allowed = new Set(roster.rows.map((r) => r.placementId));
  let saved = 0, cleared = 0;
  for (const mk of marks) {
    if (!allowed.has(mk.placementId)) throw new UserError("One of the workers is not placed at this site on that day.");
    const code = mk.code.trim().toUpperCase();
    if (!code) {
      cleared += (await db.delete(dailyAttendance).where(and(eq(dailyAttendance.tenantId, tenantId), eq(dailyAttendance.placementId, mk.placementId), eq(dailyAttendance.day, day))).returning()).length;
      continue;
    }
    if (!(DAY_CODES as readonly string[]).includes(code)) throw new UserError(`Unknown attendance code ${code}.`);
    const ot = Math.max(0, Math.min(24, Number(mk.otHours) || 0));
    await db.insert(dailyAttendance).values({ tenantId, placementId: mk.placementId, day, code, otHours: ot, source: "manual", markedBy: userId })
      .onConflictDoUpdate({ target: [dailyAttendance.placementId, dailyAttendance.day], set: { code, otHours: ot, source: "manual", markedBy: userId, updatedAt: new Date() } });
    saved++;
  }
  return { saved, cleared };
}

/** Marks present from an employee's check-in, unless HR already marked the day. Silently skips a closed month. */
export async function markFromCheckin(db: DB, tenantId: number, placementId: number, day: string) {
  const [p] = await db.select({ siteId: placements.siteId }).from(placements).where(and(eq(placements.tenantId, tenantId), eq(placements.id, placementId)));
  if (!p) return false;
  const { y, m } = ymOf(day);
  try { await assertMonthOpen(db, tenantId, p.siteId, y, m); } catch { return false; }
  const r = await db.insert(dailyAttendance).values({ tenantId, placementId, day, code: "P", source: "checkin" }).onConflictDoNothing().returning();
  return r.length > 0;
}

/**
 * Month grid for a site: every worker placed in the month and their code for each day
 * ("" = not marked, "-" = not placed that day, "~" = still to come and not marked).
 */
export async function monthGrid(db: DB, tenantId: number, siteId: number, y: number, m: number, siteIds?: number[] | null, today = localToday()) {
  assertSite(siteId, siteIds);
  await getSite(db, tenantId, siteId);
  const from = monthStart(y, m), to = monthEnd(y, m), days = daysInMonth(y, m);
  const pls = await db.select({ id: placements.id, code: employees.employeeCode, name: employees.name, doj: placements.dateOfJoining, doe: placements.dateOfExit })
    .from(placements).innerJoin(employees, eq(employees.id, placements.employeeId))
    .where(and(eq(placements.tenantId, tenantId), eq(placements.siteId, siteId), lte(placements.dateOfJoining, to), sql`(${placements.dateOfExit} is null or ${placements.dateOfExit} >= ${from})`))
    .orderBy(asc(employees.employeeCode));
  const marks = pls.length ? await db.select().from(dailyAttendance)
    .where(and(eq(dailyAttendance.tenantId, tenantId), inArray(dailyAttendance.placementId, pls.map((p) => p.id)), gte(dailyAttendance.day, from), lte(dailyAttendance.day, to))) : [];
  const rows = pls.map((p) => {
    const codes: string[] = [];
    let ot = 0;
    for (let d = 1; d <= days; d++) {
      const iso = `${from.slice(0, 8)}${String(d).padStart(2, "0")}`;
      if (iso < p.doj || (p.doe && iso > p.doe)) { codes.push("-"); continue; }
      const mk = marks.find((x) => x.placementId === p.id && x.day === iso);
      codes.push(mk?.code ?? (iso > today ? "~" : ""));
      ot += mk?.otHours ?? 0;
    }
    return { placementId: p.id, code: p.code, name: p.name, codes, otHours: ot };
  });
  return { days, rows, marked: marks.length };
}

/** Adds up a worker's day codes into month totals. Past days not marked count as absent; days still to come are not counted. */
export function totalsFromCodes(codes: string[]) {
  const t = { worked: 0, weeklyOffs: 0, holidays: 0, cl: 0, sl: 0, el: 0, ml: 0, lop: 0, unmarked: 0, future: 0 };
  for (const c of codes) {
    if (c === "-") continue;
    if (c === "~") { t.future++; continue; }
    if (c === "P") t.worked++;
    else if (c === "HD") { t.worked += 0.5; t.lop += 0.5; }
    else if (c === "WO") t.weeklyOffs++;
    else if (c === "PH") t.holidays++;
    else if (c === "CL") t.cl++;
    else if (c === "SL") t.sl++;
    else if (c === "EL") t.el++;
    // maternity leave is counted on its own: payroll decides whether ESI or the company pays
    else if (c === "ML") t.ml++;
    // paternity leave is paid leave (shown with earned leave in the month totals)
    else if (c === "PL") t.el++;
    else { t.lop++; if (c === "") t.unmarked++; }
  }
  return t;
}

/**
 * Writes the month's attendance for a site from the daily marks (only workers with at least one mark).
 * The day-wise codes are kept as the muster codes, so Form XVI shows exactly what was marked.
 */
export async function rollUpMonth(db: DB, tenantId: number, siteId: number, y: number, m: number, siteIds?: number[] | null) {
  assertSite(siteId, siteIds);
  await assertMonthOpen(db, tenantId, siteId, y, m);
  await openMonth(db, tenantId, y, m, [siteId]);
  const [per] = await db.select().from(periods).where(and(eq(periods.tenantId, tenantId), eq(periods.siteId, siteId), eq(periods.year, y), eq(periods.month, m)));
  if (!per) throw new UserError("The site is not active, so its month cannot be opened.");
  const grid = await monthGrid(db, tenantId, siteId, y, m, siteIds);
  const withMarks = grid.rows.filter((r) => r.codes.some((c) => c !== "" && c !== "-" && c !== "~"));
  let unmarked = 0;
  for (const r of withMarks) {
    const t = totalsFromCodes(r.codes);
    unmarked += t.unmarked;
    const paidLeave = t.cl + t.sl + t.el;
    const values = {
      tenantId, periodId: per.id, placementId: r.placementId, worked: t.worked, weeklyOffs: t.weeklyOffs, holidays: t.holidays,
      cl: t.cl, sl: t.sl, el: t.el, paidLeave, maternity: t.ml, lop: t.lop, otHours: r.otHours,
      paidDays: paidDaysOf({ worked: t.worked, weeklyOffs: t.weeklyOffs, holidays: t.holidays, cl: t.cl, sl: t.sl, el: t.el, paidLeave, lop: t.lop, otHours: r.otHours }, grid.days),
      musterCodes: r.codes.map((c) => (c === "" ? "A" : c === "~" ? "-" : c === "HD" ? "P/2" : c)).join(","), remarks: t.unmarked ? `From daily attendance; ${t.unmarked} unmarked day(s) counted as absent` : "From daily attendance",
    };
    await db.insert(attendance).values(values).onConflictDoUpdate({
      target: [attendance.periodId, attendance.placementId],
      set: { worked: values.worked, weeklyOffs: values.weeklyOffs, holidays: values.holidays, cl: values.cl, sl: values.sl, el: values.el, paidLeave, maternity: values.maternity, lop: values.lop, paidDays: values.paidDays, otHours: values.otHours, musterCodes: values.musterCodes, remarks: values.remarks },
    });
  }
  if (withMarks.length) {
    // a fresh register must be checked and approved again before payroll
    await db.update(periods).set({ status: "Attendance Validated", attendanceApprovedAt: null, attendanceApprovedBy: null }).where(and(eq(periods.id, per.id), sql`${periods.status} not in ('Approved','Locked')`));
    const emps = await db.select({ e: placements.employeeId }).from(placements).where(inArray(placements.id, withMarks.map((r) => r.placementId)));
    await postLeave(db, tenantId, y, [...new Set(emps.map((x) => x.e))]);
  }
  const notOver = monthEnd(y, m) > localToday();
  return { periodId: per.id, workers: withMarks.length, notMarked: grid.rows.length - withMarks.length, unmarkedDays: unmarked, notOver };
}

export interface RunMonthResult { siteId: number; siteName: string; periodId: number | null; ok: boolean; message: string; needsApproval?: boolean }

/**
 * One button at month end for each site, in order: 1 the attendance register is made from the daily marks; 2 HR
 * checks and approves it (on the month's page); 3 pressing the button again runs payroll. Each site gets a
 * plain-language result; one site's problem does not stop the others.
 */
export async function runMonth(db: DB, tenantId: number, y: number, m: number, siteIds?: number[] | null): Promise<RunMonthResult[]> {
  const list = await db.select().from(sites).where(and(eq(sites.tenantId, tenantId), eq(sites.status, "Active")));
  const mine = list.filter((s) => !siteIds || siteIds.includes(s.id));
  const out: RunMonthResult[] = [];
  for (const s of mine) {
    try {
      const [already] = await db.select().from(periods).where(and(eq(periods.tenantId, tenantId), eq(periods.siteId, s.id), eq(periods.year, y), eq(periods.month, m)));
      if (already && CLOSED.includes(already.status)) {
        out.push({ siteId: s.id, siteName: s.siteName, periodId: already.id, ok: true, message: `Already ${already.status.toLowerCase()}. Nothing to do.` });
        continue;
      }
      // approved register: payroll runs on it as it is
      if (already?.attendanceApprovedAt) {
        const r = await runPayroll(db, tenantId, already.id);
        out.push({ siteId: s.id, siteName: s.siteName, periodId: already.id, ok: true, message: `Payroll done for ${r.workers} workers on the approved attendance register. Net pay Rs ${r.net.toLocaleString("en-IN")}. Your admin approves and locks the month.` });
        continue;
      }
      const roll = await rollUpMonth(db, tenantId, s.id, y, m, siteIds);
      const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(attendance).where(eq(attendance.periodId, roll.periodId));
      if (!n) {
        out.push({ siteId: s.id, siteName: s.siteName, periodId: roll.periodId, ok: false, message: "No attendance yet. Mark daily attendance or upload the month's file first." });
        continue;
      }
      const notes = [
        roll.notOver && roll.workers ? "the month is not over yet, so days still to come are not counted" : "",
        roll.unmarkedDays ? `${roll.unmarkedDays} day(s) were not marked and count as absent` : "",
        roll.notMarked && roll.workers ? `${roll.notMarked} worker(s) have no daily marks and keep their uploaded attendance` : "",
      ].filter(Boolean);
      out.push({ siteId: s.id, siteName: s.siteName, periodId: roll.periodId, ok: true, needsApproval: true,
        message: `Attendance register ready for ${roll.workers} workers.${notes.length ? " Note: " + notes.join("; ") + "." : ""} Open it, check the days and approve it; then press Run month again to run payroll.` });
    } catch (e) {
      out.push({ siteId: s.id, siteName: s.siteName, periodId: null, ok: false, message: e instanceof Error ? e.message : String(e) });
    }
  }
  return out;
}
