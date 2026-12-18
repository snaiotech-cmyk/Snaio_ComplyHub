/** Exit with full and final settlement, and salary revision. */
import { and, desc, eq, inArray, ne } from "drizzle-orm";
import type { DB } from "../db";
import { advances, companyProfile, employees, exits, leaveBalances, placements, salaryRevisions, users } from "../db/schema";
import { calculateExit } from "../leave-exit";
import { r2 } from "../payroll/round";
import { getResource } from "../resources";
import { UserError } from "./monthly";
import { saveRecord } from "./records";

export const EXIT_REASONS = ["Resigned", "Contract ended", "Transferred", "Terminated", "Absconding", "Retired", "Death"] as const;

async function placement(db: DB, tenantId: number, placementId: number) {
  const [p] = await db.select().from(placements).where(and(eq(placements.tenantId, tenantId), eq(placements.id, placementId)));
  if (!p) throw new UserError("Worker placement not found.");
  return p;
}

export async function exitPreview(db: DB, tenantId: number, placementId: number, exitDate: string, exitReason: string, noticeDaysShort: number) {
  const p = await placement(db, tenantId, placementId);
  if (p.status !== "Active") throw new UserError("This placement has already ended.");
  const wage = p.wageType === "Daily" ? r2(p.dailyRate * 26) : r2(p.basic + p.da);
  const [el] = await db.select().from(leaveBalances)
    .where(and(eq(leaveBalances.tenantId, tenantId), eq(leaveBalances.employeeId, p.employeeId), eq(leaveBalances.leaveType, "EL")))
    .orderBy(desc(leaveBalances.year)).limit(1);
  const adv = await db.select().from(advances).where(and(eq(advances.tenantId, tenantId), eq(advances.placementId, p.id), eq(advances.status, "Active")));
  const pending = r2(adv.reduce((s, a) => s + a.balance, 0));
  const [co] = await db.select({ freq: companyProfile.bonusFrequency, pct: companyProfile.bonusPct }).from(companyProfile).where(eq(companyProfile.tenantId, tenantId));
  const calc = calculateExit({
    // paid with each month's salary: nothing left to pay at the exit
    bonusPct: co?.freq === "Monthly" ? 0 : co?.pct || 8.33,
    dateOfJoining: new Date(p.dateOfJoining + "T00:00:00Z"), exitDate: new Date(exitDate + "T00:00:00Z"), exitReason,
    monthlyBasicDa: wage, elBalance: Math.max(el?.closing ?? 0, 0), pendingAdvance: pending, noticeDaysShort,
  });
  return { p, wage, calc, advances: adv.map((a) => ({ id: a.id, kind: a.kind, date: a.entryDate, amount: a.totalAmount, balance: a.balance })) };
}

export interface ExitInput { placementId: number; exitDate: string; exitReason: string; noticeDaysShort: number; remarks?: string }
const figures = (wage: number, c: Awaited<ReturnType<typeof exitPreview>>["calc"]) => ({
  monthlyBasicDa: wage, serviceYears: c.serviceYears, fullYears: c.fullYears, elBalance: c.elBalance, leaveEncashment: c.leaveEncashment, gratuity: c.gratuity,
  bonusDue: c.bonusDue, pendingAdvance: c.pendingAdvance, noticeRecovery: c.noticeRecovery, netSettlement: c.netSettlement,
});

/** Step 1: the exit is started. The worker stays active and on the attendance until it is completed. */
export async function startExit(db: DB, tenantId: number, input: ExitInput, by: string) {
  if (!EXIT_REASONS.includes(input.exitReason as (typeof EXIT_REASONS)[number])) throw new UserError("Pick a reason.");
  const { p, wage, calc } = await exitPreview(db, tenantId, input.placementId, input.exitDate, input.exitReason, input.noticeDaysShort);
  return db.transaction(async (tx) => {
    // one open exit per placement, even when two people press the button together
    await tx.select({ id: placements.id }).from(placements).where(eq(placements.id, p.id)).for("update");
    const [open] = await tx.select({ id: exits.id }).from(exits).where(and(eq(exits.tenantId, tenantId), eq(exits.placementId, p.id), inArray(exits.status, ["Initiated", "Approved"])));
    if (open) throw new UserError("An exit is already started for this worker. Open it from the list.");
    const [x] = await tx.insert(exits).values({
      tenantId, placementId: p.id, exitDate: input.exitDate, exitReason: input.exitReason, noticeDaysShort: input.noticeDaysShort, remarks: input.remarks, ...figures(wage, calc), status: "Initiated", initiatedBy: by,
    }).returning();
    return x;
  });
}

async function exitRow(db: DB, tenantId: number, id: number) {
  const [x] = await db.select().from(exits).where(and(eq(exits.tenantId, tenantId), eq(exits.id, id))).for("update");
  if (!x) throw new UserError("Exit not found.");
  return x;
}

/** Step 2. Site HR can approve and complete an exit at their own site; no higher approval is needed. */
export async function approveExit(db: DB, tenantId: number, id: number, by: string) {
  return db.transaction(async (tx) => {
    const x = await exitRow(tx as unknown as DB, tenantId, id);
    if (x.status !== "Initiated") throw new UserError(`This exit is already ${x.status.toLowerCase()}.`);
    await tx.update(exits).set({ status: "Approved", approvedBy: by, approvedAt: new Date() }).where(eq(exits.id, id));
  });
}

/** An exit started by mistake, or a worker who stays. Nothing was changed on the worker yet. */
export async function cancelExit(db: DB, tenantId: number, id: number) {
  await db.transaction(async (tx) => {
    const x = await exitRow(tx as unknown as DB, tenantId, id);
    if (!["Initiated", "Approved"].includes(x.status)) throw new UserError("A completed exit cannot be cancelled.");
    await tx.delete(exits).where(eq(exits.id, id));
  });
}

/** Step 3: marks the worker as exited in the masters, with the full and final worked out again on today's figures. */
export async function completeExit(db: DB, tenantId: number, id: number, by: string) {
  return db.transaction(async (tx) => {
    const t = tx as unknown as DB;
    const x = await exitRow(t, tenantId, id);
    if (x.status !== "Approved") throw new UserError(x.status === "Initiated" ? "Approve the exit first." : "This exit is already completed.");
    const { p, wage, calc } = await exitPreview(t, tenantId, x.placementId, x.exitDate, x.exitReason, x.noticeDaysShort);
    const [done] = await tx.update(exits).set({ ...figures(wage, calc), status: "Exited", exitedBy: by, exitedAt: new Date() }).where(eq(exits.id, id)).returning();
    await tx.update(placements).set({ dateOfExit: x.exitDate, status: "Completed" }).where(eq(placements.id, p.id));
    // advances still due are settled in the full and final
    await tx.update(advances).set({ status: "Closed", balance: 0 }).where(and(eq(advances.tenantId, tenantId), eq(advances.placementId, p.id), eq(advances.status, "Active")));
    const others = await tx.select({ id: placements.id }).from(placements)
      .where(and(eq(placements.tenantId, tenantId), eq(placements.employeeId, p.employeeId), eq(placements.status, "Active"), ne(placements.id, p.id)));
    if (!others.length) {
      await tx.update(employees).set({ status: "Exited" }).where(eq(employees.id, p.employeeId));
      // a worker who has left can no longer sign in to the employee portal
      await tx.update(users).set({ active: false }).where(and(eq(users.tenantId, tenantId), eq(users.employeeId, p.employeeId), eq(users.role, "employee")));
    }
    if (calc.elBalance > 0 && calc.leaveEncashment > 0) {
      const year = Number(x.exitDate.slice(0, 4));
      const [lb] = await tx.select().from(leaveBalances).where(and(eq(leaveBalances.tenantId, tenantId), eq(leaveBalances.employeeId, p.employeeId), eq(leaveBalances.year, year), eq(leaveBalances.leaveType, "EL")));
      if (lb) await tx.update(leaveBalances).set({ encashed: lb.encashed + calc.elBalance, closing: r2(lb.closing - calc.elBalance) }).where(eq(leaveBalances.id, lb.id));
    }
    return done;
  });
}

/** Step 4: the settlement is paid. */
export async function payExit(db: DB, tenantId: number, id: number) {
  const r = await db.update(exits).set({ status: "Paid" }).where(and(eq(exits.tenantId, tenantId), eq(exits.id, id), eq(exits.status, "Exited"))).returning({ id: exits.id });
  if (!r.length) throw new UserError("Complete the exit before marking the settlement as paid.");
}

/** All the steps at once (the same person may do them all). */
export async function recordExit(db: DB, tenantId: number, input: ExitInput, by = "HR") {
  return db.transaction(async (tx) => {
    const t = tx as unknown as DB;
    const x = await startExit(t, tenantId, input, by);
    await approveExit(t, tenantId, x.id, by);
    return completeExit(t, tenantId, x.id, by);
  });
}

export async function reviseSalary(db: DB, tenantId: number, input: {
  placementId: number; effectiveFrom: string; reason: string; remarks?: string;
  basic: number; da: number; hra: number; conveyance: number; special: number; dailyRate: number;
}) {
  const p = await placement(db, tenantId, input.placementId);
  const old = { basic: p.basic, da: p.da, hra: p.hra, conveyance: p.conveyance, special: p.special, dailyRate: p.dailyRate };
  await db.insert(salaryRevisions).values({
    tenantId, placementId: p.id, effectiveFrom: input.effectiveFrom, oldValues: old, reason: input.reason, remarks: input.remarks,
    newBasic: input.basic, newDa: input.da, newHra: input.hra, newConveyance: input.conveyance, newSpecial: input.special, newDailyRate: input.dailyRate,
  });
  const res = getResource("placements")!;
  const { id: _id, tenantId: _t, createdAt: _c, ...rest } = p;
  void _id; void _t; void _c;
  return saveRecord(db, tenantId, res, p.id, {
    // a typed revision no longer follows the CTC it started from
    ...rest, ctcMonthly: 0, basic: input.basic, da: input.da, hra: input.hra, conveyance: input.conveyance, special: input.special, dailyRate: input.dailyRate,
  });
}
