/**
 * Default masters copied into every new company (same as the v19 Setup Wizard).
 */
import type { Calculation } from "./payroll/engine";

export const STATES = ["Tamil Nadu", "Andhra Pradesh", "Karnataka", "Kerala", "Telangana", "Puducherry", "Maharashtra"] as const;
export const SCHEDULES = ["Security Services", "Housekeeping and Cleaning", "Engineering and Factory", "Shops and Establishments", "Other"] as const;
export const SKILLS = ["Unskilled", "Semi-Skilled", "Skilled", "Highly Skilled"] as const;
export const ZONES = ["All Zones", "Zone A", "Zone B", "Zone C", "Zone D"] as const;
export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;
export const WAGE_BASES = ["Calendar days of period", "Fixed 26 days", "Fixed 30 days"] as const;
export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"] as const;
export const STATE_CODES: Record<string, string> = {
  "Tamil Nadu": "TN", "Andhra Pradesh": "AP", Karnataka: "KA", Kerala: "KL", Telangana: "TS", Puducherry: "PY", Maharashtra: "MH",
};

export const SEED_PAY_COMPONENTS: {
  code: string; name: string; type: "Earning" | "Deduction"; calculation: Calculation; defaultValue: number;
  prorate: boolean; inPf: boolean; excludePf?: boolean; inEsi: boolean; inBonus: boolean; taxable: boolean; sortOrder: number;
}[] = [
  { code: "OA", name: "Other Allowance", type: "Earning", calculation: "Monthly input", defaultValue: 0, prorate: true, inPf: false, inEsi: true, inBonus: false, taxable: true, sortOrder: 1 },
  { code: "ARR", name: "Arrears", type: "Earning", calculation: "Monthly input", defaultValue: 0, prorate: false, inPf: true, inEsi: true, inBonus: false, taxable: true, sortOrder: 2 },
  { code: "BON", name: "Bonus (paid monthly)", type: "Earning", calculation: "Monthly input", defaultValue: 0, prorate: false, inPf: false, excludePf: true, inEsi: false, inBonus: false, taxable: true, sortOrder: 3 },
  { code: "INC", name: "Incentive", type: "Earning", calculation: "Monthly input", defaultValue: 0, prorate: false, inPf: false, excludePf: true, inEsi: true, inBonus: false, taxable: true, sortOrder: 4 },
  { code: "NSA", name: "Night Shift Allowance", type: "Earning", calculation: "Fixed per month", defaultValue: 0, prorate: true, inPf: false, inEsi: true, inBonus: false, taxable: true, sortOrder: 5 },
  { code: "WA", name: "Washing Allowance", type: "Earning", calculation: "Fixed per month", defaultValue: 0, prorate: true, inPf: false, inEsi: true, inBonus: false, taxable: true, sortOrder: 6 },
  { code: "MED", name: "Medical Allowance", type: "Earning", calculation: "Fixed per month", defaultValue: 0, prorate: true, inPf: false, inEsi: true, inBonus: false, taxable: true, sortOrder: 7 },
  { code: "SA", name: "Special Allowance (extra)", type: "Earning", calculation: "Fixed per month", defaultValue: 0, prorate: true, inPf: false, inEsi: true, inBonus: false, taxable: true, sortOrder: 8 },
  { code: "CAN", name: "Canteen Deduction", type: "Deduction", calculation: "Monthly input", defaultValue: 0, prorate: false, inPf: false, inEsi: true, inBonus: false, taxable: true, sortOrder: 9 },
  { code: "UNI", name: "Uniform Deduction", type: "Deduction", calculation: "Monthly input", defaultValue: 0, prorate: false, inPf: false, inEsi: true, inBonus: false, taxable: true, sortOrder: 10 },
];

/** Employee / employer LWF and the months it is deducted. */
export const SEED_LWF: Record<string, { employee: number; employer: number; months: number[] }> = {
  "Tamil Nadu": { employee: 20, employer: 40, months: [12] },
  Karnataka: { employee: 50, employer: 100, months: [12] },
  "Andhra Pradesh": { employee: 30, employer: 70, months: [12] },
  Telangana: { employee: 2, employer: 5, months: [12] },
  Kerala: { employee: 50, employer: 50, months: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] },
  Puducherry: { employee: 0, employer: 0, months: [] },
  Maharashtra: { employee: 25, employer: 75, months: [6, 12] },
};

type Slab = [from: number, to: number, amount: number, feb: number];
export const SEED_PT: Record<string, { basis: "Monthly" | "Half-yearly"; months: number[]; localBody: string; slabs: Slab[] }> = {
  "Tamil Nadu": { basis: "Half-yearly", months: [9, 3], localBody: "Greater Chennai Corporation", slabs: [[0, 21000, 0, 0], [21001, 30000, 180, 0], [30001, 45000, 425, 0], [45001, 60000, 930, 0], [60001, 75000, 1250, 0], [75001, 0, 1500, 0]] },
  Karnataka: { basis: "Monthly", months: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], localBody: "", slabs: [[0, 24999.99, 0, 0], [25000, 0, 200, 300]] },
  "Andhra Pradesh": { basis: "Monthly", months: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], localBody: "", slabs: [[0, 15000, 0, 0], [15001, 20000, 150, 0], [20001, 0, 200, 0]] },
  Telangana: { basis: "Monthly", months: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], localBody: "", slabs: [[0, 15000, 0, 0], [15001, 20000, 150, 0], [20001, 0, 200, 0]] },
  Kerala: { basis: "Half-yearly", months: [9, 3], localBody: "", slabs: [[0, 11999, 0, 0], [12000, 17999, 120, 0], [18000, 29999, 180, 0], [30000, 44999, 300, 0], [45000, 99999, 450, 0], [100000, 124999, 600, 0], [125000, 0, 1250, 0]] },
  Puducherry: { basis: "Half-yearly", months: [9, 3], localBody: "", slabs: [] },
  Maharashtra: { basis: "Monthly", months: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], localBody: "", slabs: [[0, 7500, 0, 0], [7501, 10000, 175, 0], [10001, 0, 200, 300]] },
};

/** Two EPF regimes: Rs 15,000 ceiling before 17 Sep 2026, Rs 25,000 from then (as researched for v19). */
export const SEED_STATUTORY = [
  { effectiveFrom: "2024-04-01", regimeVersion: "Pre-17 Sep 2026", epfWageCeiling: 15000, epfWageBasis: "Basic + DA", sourceNote: "EPF ceiling Rs 15,000." },
  { effectiveFrom: "2026-09-17", regimeVersion: "Labour Code 2026 Rules", epfWageCeiling: 25000, epfWageBasis: "All except HRA", sourceNote: "EPF ceiling Rs 25,000 from 17 Sep 2026 (PIB / Gazette Sep 2026); PF on Basic + DA and the other components except HRA." },
].map((r) => ({
  ...r,
  epfEmployeePct: 12, epfEmployerPct: 12, epfCeilingApplies: true,
  esiEmployeePct: 0.75, esiEmployerPct: 3.25, esiWageCeiling: 21000, esiDisabilityCeiling: 25000, esiExemptDailyWage: 176,
  maxDeductionPct: 50, otRateMultiplier: 2, dailyWageDays: 26,
}));

export const SEED_TAX_CONFIG = {
  financialYear: "2026-27", stdDeductionNew: 75000, stdDeductionOld: 50000, rebateLimitNew: 1200000, rebateMaxNew: 60000,
  rebateLimitOld: 500000, rebateMaxOld: 12500, max80C: 150000, cessPct: 4,
};
export const SEED_TAX_SLABS: { regime: "New" | "Old"; fromAmount: number; toAmount: number; ratePct: number }[] = [
  ...([[0, 400000, 0], [400000, 800000, 5], [800000, 1200000, 10], [1200000, 1600000, 15], [1600000, 2000000, 20], [2000000, 2400000, 25], [2400000, 0, 30]] as const)
    .map(([f, t, r]) => ({ regime: "New" as const, fromAmount: f, toAmount: t, ratePct: r })),
  ...([[0, 250000, 0], [250000, 500000, 5], [500000, 1000000, 20], [1000000, 0, 30]] as const)
    .map(([f, t, r]) => ({ regime: "Old" as const, fromAmount: f, toAmount: t, ratePct: r })),
];

export type LeaveAccrual = "Monthly" | "Yearly on 1 January" | "1 day per 20 days worked";
export const SEED_LEAVE: Record<string, Record<"CL" | "SL" | "EL", [number, LeaveAccrual]>> = {
  "Tamil Nadu": { CL: [12, "Monthly"], SL: [12, "Monthly"], EL: [12, "1 day per 20 days worked"] },
  "Andhra Pradesh": { CL: [12, "Monthly"], SL: [12, "Monthly"], EL: [15, "1 day per 20 days worked"] },
  Karnataka: { CL: [12, "Monthly"], SL: [12, "Monthly"], EL: [18, "1 day per 20 days worked"] },
  Kerala: { CL: [12, "Monthly"], SL: [12, "Monthly"], EL: [12, "1 day per 20 days worked"] },
  Telangana: { CL: [12, "Monthly"], SL: [12, "Monthly"], EL: [15, "1 day per 20 days worked"] },
  Puducherry: { CL: [12, "Monthly"], SL: [12, "Monthly"], EL: [12, "1 day per 20 days worked"] },
  Maharashtra: { CL: [8, "Monthly"], SL: [7, "Monthly"], EL: [18, "1 day per 20 days worked"] },
};

export const SEED_BANK_LAYOUT = {
  bankName: "Generic", layoutCode: "GENERIC-CSV",
  headerRow: "Employee ID,Beneficiary Name,Account Number,IFSC,Amount,Narration",
  columnOrder: "EMPID,NAME,ACCOUNT,IFSC,AMOUNT,NARRATION", delimiter: "Comma", isDefault: true,
};

/** National holidays added for every state. Companies add state holidays themselves. */
export const SEED_HOLIDAYS = [
  { stateName: "All States", date: "-01-26", name: "Republic Day", type: "National" },
  { stateName: "All States", date: "-05-01", name: "May Day", type: "National" },
  { stateName: "All States", date: "-08-15", name: "Independence Day", type: "National" },
  { stateName: "All States", date: "-10-02", name: "Gandhi Jayanti", type: "National" },
];

/**
 * Form numbers per state, built from the document catalogue. Per-site registers get a row for every state
 * (the state's own rules name), the rest one "Central" row.
 */
export function seedFormNumbers(defs: { key: string; name: string; act: string; form: string; stateForms?: Record<string, string>; ruleRef?: string; perSite?: boolean; scope: string }[]) {
  const out: { docKey: string; stateName: string; formNo: string; title: string; actName: string; ruleRef: string | null }[] = [];
  for (const d of defs) {
    out.push({ docKey: d.key, stateName: "Central", formNo: d.form, title: d.name, actName: d.act.includes("Contract Labour") ? "Contract Labour (Regulation and Abolition) Central Rules, 1971" : d.act, ruleRef: d.ruleRef ?? null });
    const states = d.perSite || d.key === "lwf-form-d" ? STATES : (Object.keys(d.stateForms ?? {}) as string[]);
    for (const st of states) {
      out.push({
        docKey: d.key, stateName: st, formNo: d.stateForms?.[st] ?? d.form, title: d.name,
        actName: d.act.includes("Contract Labour") ? `${st} Contract Labour (Regulation and Abolition) Rules` : d.key === "lwf-form-d" ? `${st} Labour Welfare Fund Rules` : d.act,
        ruleRef: d.ruleRef ?? null,
      });
    }
  }
  return out;
}
