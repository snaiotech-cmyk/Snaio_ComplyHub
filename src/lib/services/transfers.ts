/**
 * Transfers: a worker moves from one site to another. HR or a Site HR asks; the Super Admin, head office HR or
 * the Division Manager of both sites approves. Approving ends the old placement the day before and starts a new
 * placement at the new site with the same pay, so registers of each site show the right workers for each month.
 */
import { and, desc, eq, inArray, or } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { DB } from "../db";
import { employees, placements, sites, transfers } from "../db/schema";
import { getResource } from "../resources";
import { canApproveTransfer } from "../roles";
import { assertDateOpenForPlacement } from "./locks";
import { UserError } from "./monthly";
import { saveRecord } from "./records";

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const dayBefore = (iso: string) => {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
};

export interface TransferActor { id: number; role: string; allowedSiteIds: number[] | null }

export async function requestTransfer(db: DB, tenantId: number, a: TransferActor, input: { placementId: number; toSiteId: number; effectiveDate: string; reason: string; designation?: string }) {
  const reason = input.reason.trim();
  if (!ISO.test(input.effectiveDate)) throw new UserError("Pick the date the worker starts at the new site.");
  if (reason.length < 3) throw new UserError("Give a reason for the transfer.");
  const [p] = await db.select().from(placements).where(and(eq(placements.tenantId, tenantId), eq(placements.id, input.placementId)));
  if (!p || p.status !== "Active") throw new UserError("Pick a worker who is working at a site now.");
  if (a.allowedSiteIds && !a.allowedSiteIds.includes(p.siteId)) throw new UserError("You can only transfer workers from your own sites.");
  const [to] = await db.select().from(sites).where(and(eq(sites.tenantId, tenantId), eq(sites.id, input.toSiteId)));
  if (!to || to.status !== "Active") throw new UserError("Pick an active site to move the worker to.");
  if (to.id === p.siteId) throw new UserError("The worker is already at that site.");
  if (input.effectiveDate <= p.dateOfJoining) throw new UserError("The transfer date must be after the worker joined the current site.");
  const [open] = await db.select({ id: transfers.id }).from(transfers)
    .where(and(eq(transfers.tenantId, tenantId), eq(transfers.placementId, p.id), eq(transfers.status, "Pending")));
  if (open) throw new UserError("This worker already has a transfer waiting for approval.");
  const [row] = await db.insert(transfers).values({
    tenantId, placementId: p.id, fromSiteId: p.siteId, toSiteId: to.id, effectiveDate: input.effectiveDate,
    designation: input.designation?.trim() || null, reason: reason.slice(0, 500), requestedBy: a.id,
  }).returning();
  return row;
}

/** Whether this user may approve this transfer: an approving role, and both sites inside their sites. */
export function mayDecide(a: TransferActor, t: { fromSiteId: number; toSiteId: number }) {
  if (!canApproveTransfer(a.role)) return false;
  if (!a.allowedSiteIds) return true;
  return a.allowedSiteIds.includes(t.fromSiteId) && a.allowedSiteIds.includes(t.toSiteId);
}

export async function decideTransfer(db: DB, tenantId: number, a: TransferActor, id: number, approve: boolean, note?: string) {
  const [t] = await db.select().from(transfers).where(and(eq(transfers.tenantId, tenantId), eq(transfers.id, id)));
  if (!t) throw new UserError("Transfer not found.");
  if (t.status !== "Pending") throw new UserError(`This transfer was already ${t.status.toLowerCase()}.`);
  if (!mayDecide(a, t)) throw new UserError(canApproveTransfer(a.role) ? "Only someone who looks after both sites can approve this transfer." : "Your Super Admin, head office HR or Division Manager approves transfers.");
  if (!approve) {
    await db.update(transfers).set({ status: "Rejected", decidedBy: a.id, decidedAt: new Date(), decisionNote: note?.trim() || null }).where(eq(transfers.id, t.id));
    return { status: "Rejected" as const };
  }
  const [p] = await db.select().from(placements).where(and(eq(placements.tenantId, tenantId), eq(placements.id, t.placementId)));
  if (!p || p.status !== "Active") throw new UserError("The worker's placement has already ended, so the transfer cannot be approved.");
  const lastDay = dayBefore(t.effectiveDate);
  // neither the old site's last day nor the new site's first day may fall in an approved or locked month
  await assertDateOpenForPlacement(db, tenantId, p.id, lastDay);
  const res = getResource("placements")!;
  return db.transaction(async (tx) => {
    const d = tx as unknown as DB;
    await d.update(placements).set({ dateOfExit: lastDay, status: "Completed" }).where(eq(placements.id, p.id));
    const { id: _id, tenantId: _t, createdAt: _c, ...rest } = p;
    void _id; void _t; void _c;
    const np = await saveRecord(d, tenantId, res, null, {
      ...rest, siteId: t.toSiteId, dateOfJoining: t.effectiveDate, dateOfExit: null, status: "Active", designation: t.designation || p.designation,
    });
    await assertDateOpenForPlacement(d, tenantId, np.id as number, t.effectiveDate);
    await d.update(transfers).set({ status: "Approved", decidedBy: a.id, decidedAt: new Date(), decisionNote: note?.trim() || null, newPlacementId: np.id as number }).where(eq(transfers.id, t.id));
    return { status: "Approved" as const, newPlacementId: np.id as number };
  });
}

/** Transfers that touch the user's sites (from or to), newest first. */
export async function listTransfers(db: DB, tenantId: number, siteIds?: number[] | null, limit = 200) {
  const fromS = alias(sites, "from_site");
  const toS = alias(sites, "to_site");
  const scope = siteIds ? (siteIds.length ? or(inArray(transfers.fromSiteId, siteIds), inArray(transfers.toSiteId, siteIds)) : eq(transfers.id, -1)) : undefined;
  return db.select({
    t: transfers, code: employees.employeeCode, name: employees.name,
    from: fromS.siteName, fromCode: fromS.siteCode, to: toS.siteName, toCode: toS.siteCode,
  }).from(transfers)
    .innerJoin(placements, eq(placements.id, transfers.placementId))
    .innerJoin(employees, eq(employees.id, placements.employeeId))
    .innerJoin(fromS, eq(fromS.id, transfers.fromSiteId))
    .innerJoin(toS, eq(toS.id, transfers.toSiteId))
    .where(and(eq(transfers.tenantId, tenantId), scope))
    .orderBy(desc(transfers.id)).limit(limit);
}
