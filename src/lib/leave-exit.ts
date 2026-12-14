/** Leave accrual and full-and-final settlement rules (same as the v19 Creator app). */
import { r0, r1, r2 } from "./payroll/round";
import type { LeaveAccrual } from "./seeds";

export function leaveAccrued(rule: LeaveAccrual | "NONE", daysPerYear: number, monthsDone: number, workedInYear: number): number {
  if (rule === "Monthly") return r1((daysPerYear * monthsDone) / 12);
  if (rule === "1 day per 20 days worked") return r1(workedInYear / 20);
  if (rule === "Yearly on 1 January") return daysPerYear;
  return 0;
}

export interface ExitInput {
  dateOfJoining: Date;
  exitDate: Date;
  exitReason: string;
  monthlyBasicDa: number;
  elBalance: number;
  pendingAdvance: number;
  noticeDaysShort: number;
}

export function daysBetweenInclusive(a: Date, b: Date): number {
  const ms = Date.UTC(b.getUTCFullYear(), b.getUTCMonth(), b.getUTCDate()) - Date.UTC(a.getUTCFullYear(), a.getUTCMonth(), a.getUTCDate());
  return Math.round(ms / 86400000) + 1;
}

export function calculateExit(x: ExitInput) {
  if (x.exitDate < x.dateOfJoining) throw new Error("Last working date cannot be before the date of joining.");
  const svcDays = daysBetweenInclusive(x.dateOfJoining, x.exitDate);
  const serviceYears = r2(svcDays / 365);
  let fullYears = Math.floor(svcDays / 365);
  if (svcDays - fullYears * 365 >= 183) fullYears += 1;
  const wage = x.monthlyBasicDa;
  const gratuity = svcDays >= 1825 || x.exitReason === "Death" ? r0(((wage * 15) / 26) * fullYears) : 0;
  const leaveEncashment = r0((wage / 26) * x.elBalance);

  let fyStart = new Date(Date.UTC(x.exitDate.getUTCFullYear(), 3, 1));
  if (x.exitDate < fyStart) fyStart = new Date(Date.UTC(x.exitDate.getUTCFullYear() - 1, 3, 1));
  if (x.dateOfJoining > fyStart) fyStart = x.dateOfJoining;
  const bonusMonths = r0((daysBetweenInclusive(fyStart, x.exitDate) - 1) / 30);
  const bonus = wage <= 21000 ? r0(((Math.min(wage, 7000) * 8.33) / 100) * bonusMonths) : 0;
  const noticeRecovery = r0((wage / 26) * x.noticeDaysShort);
  const netSettlement = r0(leaveEncashment + gratuity + bonus - x.pendingAdvance - noticeRecovery);
  return {
    serviceDays: svcDays, serviceYears, fullYears, gratuity, elBalance: x.elBalance, leaveEncashment,
    bonusMonths, bonusDue: bonus, pendingAdvance: x.pendingAdvance, noticeRecovery, netSettlement,
  };
}
