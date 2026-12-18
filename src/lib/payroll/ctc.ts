/**
 * Salary from CTC (pure): the monthly cost to company is split into components the way a template says, and the
 * employer's PF and ESI are part of the CTC. Whatever is left goes to the special allowance.
 */
import { pfWagesOf, type StatutoryRule } from "./engine";
import { r0, r2 } from "./round";

export const CTC_PARTS = [
  { key: "basic", label: "Basic" }, { key: "da", label: "Dearness allowance (DA)" }, { key: "hra", label: "House rent allowance (HRA)" }, { key: "conveyance", label: "Conveyance" },
] as const;
export type CtcPart = (typeof CTC_PARTS)[number]["key"];
export const CTC_CALCS = ["% of CTC", "% of Basic", "% of Basic + DA", "Fixed per month"] as const;
export type CtcCalc = (typeof CTC_CALCS)[number];
export interface CtcRule { on: boolean; calc: CtcCalc; value: number }
export type CtcStructure = Record<CtcPart, CtcRule>;
export const DEFAULT_STRUCTURE: CtcStructure = {
  basic: { on: true, calc: "% of CTC", value: 50 }, da: { on: false, calc: "% of Basic", value: 0 },
  hra: { on: true, calc: "% of Basic", value: 40 }, conveyance: { on: false, calc: "Fixed per month", value: 1600 },
};
/** A component of the master used in the template (fixed, or a share of Basic or Basic + DA; as payroll works it out). */
export interface CtcLine { name: string; calculation: string; value: number; excludePf: boolean; inEsi: boolean }
export interface CtcBreakup {
  basic: number; da: number; hra: number; conveyance: number; special: number; lines: { name: string; amount: number }[];
  gross: number; pfWages: number; employerPf: number; employerEsi: number; ctc: number;
  employeePf: number; employeeEsi: number; takeHome: number; error?: string;
}

/** Keeps only known parts and calculations (the structure comes from a form or the database). */
export function cleanStructure(s: unknown): CtcStructure {
  const o = (s ?? {}) as Partial<Record<CtcPart, Partial<CtcRule>>>;
  return Object.fromEntries(CTC_PARTS.map(({ key }) => {
    const r = o[key] ?? DEFAULT_STRUCTURE[key];
    const calc = CTC_CALCS.includes(r.calc as CtcCalc) && !(key === "basic" && r.calc !== "% of CTC" && r.calc !== "Fixed per month") ? (r.calc as CtcCalc) : DEFAULT_STRUCTURE[key].calc;
    return [key, { on: key === "basic" || !!r.on, calc, value: Math.max(0, Number(r.value) || 0) }];
  })) as CtcStructure;
}

export function ctcBreakup(ctc: number, structure: CtcStructure, lines: CtcLine[], st: StatutoryRule): CtcBreakup {
  const part = (k: CtcPart, basic: number, da: number) => {
    const r = structure[k];
    if (!r.on) return 0;
    const base = r.calc === "% of CTC" ? ctc : r.calc === "% of Basic" ? basic : r.calc === "% of Basic + DA" ? basic + da : 100;
    return r0((base * r.value) / 100);
  };
  const basic = part("basic", 0, 0), da = part("da", basic, 0), hra = part("hra", basic, da), conveyance = part("conveyance", basic, da);
  const extra = lines.map((l) => ({ ...l, amount: r0(l.calculation === "Percent of Basic" ? (basic * l.value) / 100 : l.calculation === "Percent of Basic + DA" ? ((basic + da) * l.value) / 100 : l.value) })).filter((l) => l.amount);
  const fixed = basic + da + hra + conveyance + extra.reduce((s, l) => s + l.amount, 0);
  const noEsi = extra.filter((l) => !l.inEsi).reduce((s, l) => s + l.amount, 0);
  const cost = (special: number) => {
    const gross = fixed + special;
    const pfWages = pfWagesOf(st, { basicDa: basic + da, contractBasicDa: basic + da, others: conveyance + special + extra.filter((l) => !l.excludePf).reduce((s, l) => s + l.amount, 0), marked: 0 });
    const covered = gross <= st.esiWageCeiling;
    const employerPf = r0((pfWages * st.epfEmployerPct) / 100), employerEsi = covered ? Math.ceil(r2(((gross - noEsi) * st.esiEmployerPct) / 100)) : 0;
    return { gross, pfWages, employerPf, employerEsi, covered, total: gross + employerPf + employerEsi };
  };
  // the biggest whole-rupee special allowance whose total cost stays within the CTC. ESI stops above its ceiling, so
  // the two sides of the ceiling are searched separately and the higher pay that fits wins.
  const search = (lo: number, hi: number) => {
    if (hi < lo || cost(lo).total > ctc) return null;
    while (lo < hi) { const mid = Math.ceil((lo + hi) / 2); if (cost(mid).total <= ctc) lo = mid; else hi = mid - 1; }
    return lo;
  };
  const top = Math.max(0, Math.floor(ctc - fixed)), edge = Math.floor(st.esiWageCeiling - fixed);
  const special = search(Math.max(0, edge + 1), top) ?? search(0, Math.min(top, edge));
  const s = special ?? 0, c = cost(s);
  const employeePf = r0((c.pfWages * st.epfEmployeePct) / 100), employeeEsi = c.covered ? Math.ceil(r2(((c.gross - noEsi) * st.esiEmployeePct) / 100)) : 0;
  return {
    basic, da, hra, conveyance, special: s, lines: extra.map((l) => ({ name: l.name, amount: l.amount })), gross: c.gross, pfWages: c.pfWages, employerPf: c.employerPf, employerEsi: c.employerEsi,
    ctc: c.total, employeePf, employeeEsi, takeHome: r2(c.gross - employeePf - employeeEsi),
    ...(special == null ? { error: `The components and the employer's PF and ESI come to Rs ${c.total}, more than the CTC of Rs ${ctc}. Lower a component or raise the CTC.` } : {}),
  };
}
