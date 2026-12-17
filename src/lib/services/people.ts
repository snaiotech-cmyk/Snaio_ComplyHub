/** Exit with full and final settlement, and salary revision. */
import { and, desc, eq, ne } from "drizzle-orm";
import type { DB } from "../db";
import { advances, employees, exits, leaveBalances, placements, salaryRevisions, users } from "../db/schema";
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
  const calc = calculateExit({
    dateOfJoining: new Date(p.dateOfJoining + "T00:00:00Z"), exitDate: new Date(exitDate + "T00:00:00Z"), exitReason,
    monthlyBasicDa: wage, elBalance: Math.max(el?.closing ?? 0, 0), pendingAdvance: pending, noticeDaysShort,
  });
  return { p, wage, calc, advances: adv.map((a) => ({ id: a.id, kind: a.kind, date: a.entryDate, amount: a.totalAmount, balance: a.balance })) };
}

export async function recordExit(db: DB, tenantId: number, input: { placementId: number; exitDate: string; exitReason: string; noticeDaysShort: number; remarks?: string }) {
  if (!EXIT_REASONS.includes(input.exitReason as (typeof EXIT_REASONS)[number])) throw new UserError("Pick a reason.");
  const { p, wage, calc } = await exitPreview(db, tenantId, input.placementId, input.exitDate, input.exitReason, input.noticeDaysShort);
  return db.transaction(async (tx) => {
    const [x] = await tx.insert(exits).values({
      tenantId, placementId: p.id, exitDate: input.exitDate, exitReason: input.exitReason, noticeDaysShort: input.noticeDaysShort, monthlyBasicDa: wage,
      serviceYears: calc.serviceYears, fullYears: calc.fullYears, elBalance: calc.elBalance, leaveEncashment: calc.leaveEncashment, gratuity: calc.gratuity,
      bonusDue: calc.bonusDue, pendingAdvance: calc.pendingAdvance, noticeRecovery: calc.noticeRecovery, netSettlement: calc.netSettlement, remarks: input.remarks,
    }).returning();
    await tx.update(placements).set({ dateOfExit: input.exitDate, status: "Completed" }).where(eq(placements.id, p.id));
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
      const year = Number(input.exitDate.slice(0, 4));
      const [lb] = await tx.select().from(leaveBalances).where(and(eq(leaveBalances.tenantId, tenantId), eq(leaveBalances.employeeId, p.employeeId), eq(leaveBalances.year, year), eq(leaveBalances.leaveType, "EL")));
      if (lb) await tx.update(leaveBalances).set({ encashed: lb.encashed + calc.elBalance, closing: r2(lb.closing - calc.elBalance) }).where(eq(leaveBalances.id, lb.id));
    }
    return x;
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
    ...rest, basic: input.basic, da: input.da, hra: input.hra, conveyance: input.conveyance, special: input.special, dailyRate: input.dailyRate,
  });
}
