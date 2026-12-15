/**
 * Approved and locked months cannot change. Payroll and attendance already check the month status;
 * these guards cover the other screens that touch a month's data (monthly inputs, advances and fines
 * recovered in a closed month, maternity and accident entries dated inside a closed month).
 */
import { and, eq, gte, inArray, lte } from "drizzle-orm";
import type { DB } from "../db";
import { advanceRecoveries, periods, placements, sites } from "../db/schema";
import { MONTHS } from "../seeds";
import { CLOSED, UserError } from "./monthly";

const label = (p: { year: number; month: number; status: string }, site?: string) =>
  `${MONTHS[p.month - 1].slice(0, 3)} ${p.year}${site ? ` (${site})` : ""} is ${p.status}`;

export async function assertPeriodOpen(db: DB, tenantId: number, periodId: number | null | undefined) {
  if (!periodId) return;
  const [p] = await db.select({ p: periods, code: sites.siteCode }).from(periods).innerJoin(sites, eq(sites.id, periods.siteId))
    .where(and(eq(periods.tenantId, tenantId), eq(periods.id, periodId)));
  if (p && CLOSED.includes(p.p.status)) throw new UserError(`${label(p.p, p.code)}. Reopen the month before changing its data.`);
}

/** An advance or fine already recovered in an approved or locked month cannot be edited or deleted. */
export async function assertAdvanceEditable(db: DB, tenantId: number, advanceId: number) {
  const rows = await db.select({ p: periods, code: sites.siteCode }).from(advanceRecoveries)
    .innerJoin(periods, eq(periods.id, advanceRecoveries.periodId)).innerJoin(sites, eq(sites.id, periods.siteId))
    .where(and(eq(advanceRecoveries.tenantId, tenantId), eq(advanceRecoveries.advanceId, advanceId), inArray(periods.status, CLOSED)));
  if (rows.length) throw new UserError(`This entry was recovered in a closed month: ${label(rows[0].p, rows[0].code)}. Reopen that month first.`);
}

/** A dated entry for a worker (accident, maternity) cannot be added or changed inside a closed month of their site. */
export async function assertDateOpenForPlacement(db: DB, tenantId: number, placementId: number | null | undefined, isoDate: string | null | undefined) {
  if (!placementId || !isoDate) return;
  const y = Number(isoDate.slice(0, 4)), m = Number(isoDate.slice(5, 7));
  const [p] = await db.select({ p: periods, code: sites.siteCode }).from(placements)
    .innerJoin(periods, and(eq(periods.siteId, placements.siteId), eq(periods.year, y), eq(periods.month, m)))
    .innerJoin(sites, eq(sites.id, periods.siteId))
    .where(and(eq(placements.tenantId, tenantId), eq(placements.id, placementId), inArray(periods.status, CLOSED)));
  if (p) throw new UserError(`${label(p.p, p.code)}. Reopen the month before adding or changing entries dated in it.`);
}

/** Months between two dates (inclusive) that are closed for a site, used by tests and reports. */
export async function closedMonthsForSite(db: DB, tenantId: number, siteId: number, from: { y: number; m: number }, to: { y: number; m: number }) {
  return db.select().from(periods).where(and(eq(periods.tenantId, tenantId), eq(periods.siteId, siteId), inArray(periods.status, CLOSED),
    gte(periods.year, from.y), lte(periods.year, to.y)));
}
