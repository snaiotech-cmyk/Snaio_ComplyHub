/**
 * Frozen register details. When a month is approved, the company, client and site details are stored on
 * the period, and each worker's details, placement and day-wise muster on the payroll row. Registers of
 * an approved or locked month then print what was true that month, even if masters change later.
 */
import { and, eq, inArray, sql } from "drizzle-orm";
import type { DB } from "../db";
import { buildMuster, daysInMonth } from "../attendance";
import { attendance, clients, companyLogos, companyProfile, employees, holidays, payrollRecords, periods, placements, sites } from "../db/schema";
import { WEEKDAYS } from "../seeds";
import { monthEnd, monthStart } from "./rules";

type Emp = typeof employees.$inferSelect;
type Pl = typeof placements.$inferSelect;
type Site = typeof sites.$inferSelect;
type Client = typeof clients.$inferSelect;
type Company = typeof companyProfile.$inferSelect;

export interface PeriodSnapshot { company: Partial<Company>; site: Partial<Site>; client: Partial<Client>; takenAt: string }
export interface RecordSnapshot { employee: Partial<Emp>; placement: Partial<Pl>; muster: string[] }

const strip = <T extends Record<string, unknown>>(row: T): Partial<T> => {
  const { tenantId: _t, createdAt: _c, updatedAt: _u, ...rest } = row as Record<string, unknown>;
  void _t; void _c; void _u;
  return rest as Partial<T>;
};

/** Day-wise muster for one worker in one site-month (weekly off from the site, PH from the holiday calendar). */
export function musterFor(opts: {
  year: number; month: number; site: { stateName: string; weeklyOffDay: string };
  holidayRows: { stateName: string; holidayDate: string }[];
  att: { worked: number; weeklyOffs: number; holidays: number; cl: number; sl: number; el: number; paidLeave: number; lop: number; musterCodes: string | null } | null;
  placement: { dateOfJoining: string; dateOfExit: string | null };
}): string[] {
  const { year, month, site, att, placement } = opts;
  if (!att) return [];
  const ms = monthStart(year, month), me = monthEnd(year, month);
  const hdays = opts.holidayRows
    .filter((h) => (h.stateName === "All States" || h.stateName === site.stateName) && h.holidayDate >= ms && h.holidayDate <= me)
    .map((h) => Number(h.holidayDate.slice(8, 10)));
  return buildMuster({
    year, month, weeklyOffDay: Math.max(0, WEEKDAYS.indexOf(site.weeklyOffDay as (typeof WEEKDAYS)[number])), holidays: hdays,
    worked: att.worked, weeklyOffs: att.weeklyOffs, paidHolidays: att.holidays, cl: att.cl, sl: att.sl, el: att.el, paidLeave: att.paidLeave, lop: att.lop,
    explicit: att.musterCodes ?? undefined,
    joinDay: placement.dateOfJoining > ms ? Number(placement.dateOfJoining.slice(8, 10)) : undefined,
    exitDay: placement.dateOfExit && placement.dateOfExit < me ? Number(placement.dateOfExit.slice(8, 10)) : undefined,
  });
}

/** Stores the frozen details for one period. Call inside the approve transaction. */
export async function freezePeriod(db: DB, tenantId: number, periodId: number) {
  const [row] = await db.select({ p: periods, s: sites, c: clients }).from(periods)
    .innerJoin(sites, eq(sites.id, periods.siteId)).innerJoin(clients, eq(clients.id, sites.clientId))
    .where(and(eq(periods.tenantId, tenantId), eq(periods.id, periodId)));
  if (!row) return;
  const [co] = await db.select().from(companyProfile).where(eq(companyProfile.tenantId, tenantId));
  const snap: PeriodSnapshot = { company: co ? strip(co) : {}, site: strip(row.s), client: strip(row.c), takenAt: new Date().toISOString() };
  await db.update(periods).set({ snapshot: snap }).where(eq(periods.id, periodId));

  const recs = await db.select({ id: payrollRecords.id, e: employees, pl: placements, a: attendance }).from(payrollRecords)
    .innerJoin(employees, eq(employees.id, payrollRecords.employeeId)).innerJoin(placements, eq(placements.id, payrollRecords.placementId))
    .leftJoin(attendance, and(eq(attendance.periodId, payrollRecords.periodId), eq(attendance.placementId, payrollRecords.placementId)))
    .where(and(eq(payrollRecords.tenantId, tenantId), eq(payrollRecords.periodId, periodId)));
  const hol = await db.select({ stateName: holidays.stateName, holidayDate: holidays.holidayDate }).from(holidays).where(eq(holidays.tenantId, tenantId));
  const values = recs.map((r) => {
    const s: RecordSnapshot = {
      employee: strip(r.e), placement: strip(r.pl),
      muster: musterFor({ year: row.p.year, month: row.p.month, site: row.s, holidayRows: hol, att: r.a, placement: r.pl }),
    };
    return { id: r.id, s };
  });
  // one statement per 500 rows instead of one per worker
  for (let i = 0; i < values.length; i += 500) {
    const chunk = values.slice(i, i + 500);
    const tuples = sql.join(chunk.map((v) => sql`(${v.id}::int, ${JSON.stringify(v.s)}::jsonb)`), sql`, `);
    await db.execute(sql`update payroll_records as r set snapshot = v.s from (values ${tuples}) as v(id, s) where r.id = v.id`);
  }
}

/** Reopening a month makes it follow the live masters again. */
export async function unfreezePeriod(db: DB, tenantId: number, periodId: number) {
  await db.update(periods).set({ snapshot: null }).where(and(eq(periods.tenantId, tenantId), eq(periods.id, periodId)));
  await db.update(payrollRecords).set({ snapshot: null }).where(and(eq(payrollRecords.tenantId, tenantId), eq(payrollRecords.periodId, periodId)));
}

export interface Letterhead {
  name: string;
  address: string;
  /** PAN, GSTIN, EPF, ESIC, CLRA licence, PT and LWF numbers that are filled in */
  ids: [string, string][];
  signatory: string;
  signatoryDesignation: string;
  logo: { mime: string; data: string } | null;
  raw: Partial<Company>;
}

/** Letterhead for documents: from a frozen period when given, else the current company profile. */
export async function loadLetterhead(db: DB, tenantId: number, frozen?: Partial<Company> | null): Promise<Letterhead> {
  let c: Partial<Company> | undefined = frozen ?? undefined;
  if (!c) [c] = await db.select().from(companyProfile).where(eq(companyProfile.tenantId, tenantId));
  c ??= {};
  let logo: Letterhead["logo"] = null;
  if (c.logoId) {
    const [l] = await db.select().from(companyLogos).where(and(eq(companyLogos.tenantId, tenantId), eq(companyLogos.id, c.logoId)));
    if (l) logo = { mime: l.mime, data: l.data };
  }
  return letterheadFrom(c, logo);
}

export function letterheadFrom(c: Partial<Company>, logo: Letterhead["logo"] = null): Letterhead {
  const ids: [string, string][] = ([
    ["PAN", c.panNo], ["GSTIN", c.gstin], ["EPF code", c.pfCode], ["ESIC code", c.esiCode], ["CLRA licence", c.contractorLicenceNo],
    ["PT reg.", c.ptRegistration], ["LWF reg.", c.lwfRegistration], ["TAN", c.tanNo],
  ] as [string, string | null | undefined][]).filter((x): x is [string, string] => !!x[1]);
  return {
    name: c.companyName ?? "", address: c.companyAddress ?? "", ids, signatory: c.authorisedSignatory ?? "",
    signatoryDesignation: c.signatoryDesignation ?? "", logo, raw: c,
  };
}

/** Months in `ids` that are approved or locked. */
export async function closedPeriodIds(db: DB, tenantId: number, ids: number[]) {
  if (!ids.length) return [];
  const rows = await db.select({ id: periods.id }).from(periods)
    .where(and(eq(periods.tenantId, tenantId), inArray(periods.id, ids), inArray(periods.status, ["Approved", "Locked"])));
  return rows.map((r) => r.id);
}

export { daysInMonth };
