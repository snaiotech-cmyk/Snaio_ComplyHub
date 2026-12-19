/**
 * ComplyHub payroll engine.
 *
 * A pure function: it reads no database and has no side effects, so it can be unit tested
 * against the expected payroll sheets of the v19 test pack. The rules follow
 * fn_Calculate_Payroll_Row of the Zoho Creator v19 app.
 */
import { r0, r2 } from "./round";

export type WageBasis = "Calendar days of period" | "Fixed 26 days" | "Fixed 30 days";
export type WageType = "Monthly" | "Daily";
export type Calculation = "Fixed per month" | "Percent of Basic" | "Percent of Basic + DA" | "Monthly input";

export interface ComponentDef {
  code: string;
  name: string;
  type: "Earning" | "Deduction";
  calculation: Calculation;
  defaultValue: number;
  prorate: boolean;
  inPf: boolean;
  /** never part of PF wages under the "all except HRA" rule (HRA, bonus, incentive, reimbursements) */
  excludePf?: boolean;
  inEsi: boolean;
  inBonus: boolean;
  taxable: boolean;
}

export interface PlacementPay {
  wageType: WageType;
  dailyRate: number;
  basic: number;
  da: number;
  hra: number;
  conveyance: number;
  special: number;
}

export interface AttendanceDays {
  worked: number;
  weeklyOffs: number;
  holidays: number;
  cl: number;
  sl: number;
  el: number;
  /** Used only by the old 12-column file, which has no CL/SL/EL split. */
  paidLeave: number;
  lop: number;
  otHours: number;
  /** Maternity leave days the company pays (worked out by calculatePayroll). */
  maternityPaid?: number;
}

/** What PF is worked out on. From September 2026: Basic + DA, topped up with the other components except HRA. */
export const PF_BASES = ["Basic + DA", "All except HRA"] as const;

export interface StatutoryRule {
  /** missing = Basic + DA (rules before September 2026) */
  epfWageBasis?: string;
  epfEmployeePct: number;
  epfEmployerPct: number;
  epfWageCeiling: number;
  epfCeilingApplies: boolean;
  esiEmployeePct: number;
  esiEmployerPct: number;
  esiWageCeiling: number;
  esiDisabilityCeiling: number;
  esiExemptDailyWage: number;
  lwfEmployee: number;
  lwfEmployer: number;
  lwfMonths: number[];
  maxDeductionPct: number;
  otRateMultiplier: number;
}

export interface PtSlab {
  basis: "Monthly" | "Half-yearly";
  fromAmount: number;
  /** 0 = no upper limit */
  toAmount: number;
  amount: number;
  febAmount: number;
  months: number[];
}

export interface TaxRule {
  stdDeductionNew: number;
  stdDeductionOld: number;
  rebateLimitNew: number;
  rebateMaxNew: number;
  rebateLimitOld: number;
  rebateMaxOld: number;
  max80C: number;
  cessPct: number;
  slabs: { regime: "New" | "Old"; fromAmount: number; toAmount: number; ratePct: number }[];
}

export interface AdvanceLine {
  id: number;
  kind: "Salary Advance" | "Loan" | "Fine" | "Damage";
  balance: number;
  installment: number;
}

/**
 * Payment of Bonus Act inputs. Bonus is calculated on salary (Basic + DA + components marked for bonus),
 * but never on more than the ceiling: the higher of Rs 7,000 or the minimum wage for the worker's
 * scheduled employment. Workers above the eligibility limit (Rs 21,000) get no bonus.
 */
export interface BonusRule {
  /** set when the company pays the bonus every month: the percentage, and the component it is paid as */
  payMonthlyPct?: number;
  payAs?: ComponentDef;
  /** the Rs 7,000 floor (from the statutory master) */
  calcFloor: number;
  /** monthly minimum wage (Basic + VDA) applicable to the worker in this month, 0 if unknown */
  minimumWage: number;
  eligibilityLimit: number;
}

/** Bonus calculation ceiling: the higher of Rs 7,000 (or the master value) and the minimum wage. */
export function bonusCeiling(calcFloor: number, minimumWage: number): number {
  return Math.max(calcFloor || 7000, minimumWage || 0);
}

export interface PayrollInput {
  month: number; // 1-12
  year: number;
  calendarDays: number;
  wageBasis: WageBasis;
  pay: PlacementPay;
  attendance: AttendanceDays;
  templateLines: { component: ComponentDef; value: number }[];
  monthlyInputs: { component: ComponentDef; amount: number }[];
  advances: AdvanceLine[];
  isDisabled: boolean;
  taxRegime: "New" | "Old";
  declared80C: number;
  otherDeclarations: number;
  /** TDS typed by hand; skips the projection when set. */
  manualTds?: number | null;
  /** PT typed by hand; skips the slab lookup when set. */
  manualPt?: number | null;
  /** Half-yearly PT states: gross of the other months of this half-year (April-September, October-March): earned before, expected after. */
  halfYearPrior?: number;
  /** Days of maternity leave this month, and who pays: "Automatic" = ESI when the worker is covered by it. */
  maternity?: { days: number; paidBy: string };
  statutory: StatutoryRule;
  ptSlabs: PtSlab[];
  tax: TaxRule;
  bonus?: BonusRule;
}

export interface PayrollResult {
  paidDays: number;
  divisor: number;
  contractGross: number;
  basic: number;
  da: number;
  hra: number;
  conveyance: number;
  special: number;
  otWages: number;
  otherEarnings: number;
  gross: number;
  pfWages: number;
  esiWages: number;
  epfEmployee: number;
  esiEmployee: number;
  pt: number;
  lwfEmployee: number;
  tds: number;
  advanceDeduction: number;
  fineDeduction: number;
  otherDeductions: number;
  totalDeductions: number;
  netPay: number;
  epfEmployer: number;
  esiEmployer: number;
  lwfEmployer: number;
  ctc: number;
  componentBreakup: string;
  /** salary counted for bonus this month after the ceiling; 0 when not eligible */
  bonusWages: number;
  bonusEligible: boolean;
  maternityDays: number;
  /** salary paid by the company for those days; 0 when ESI pays */
  maternityPay: number;
  /** How much was recovered from each advance or fine, so balances can be reduced. */
  recoveries: { id: number; amount: number }[];
  warnings: string[];
}

export function paidDaysOf(a: AttendanceDays, calendarDays: number): number {
  const leave = a.cl + a.sl + a.el > 0 ? a.cl + a.sl + a.el : a.paidLeave;
  return Math.min(a.worked + a.weeklyOffs + a.holidays + leave + (a.maternityPaid ?? 0), calendarDays);
}

export function divisorOf(basis: WageBasis, calendarDays: number): number {
  if (basis === "Fixed 26 days") return 26;
  if (basis === "Fixed 30 days") return 30;
  return calendarDays;
}

/**
 * PF wages for a month.
 *  "Basic + DA": earned Basic + DA and the components marked for PF.
 *  "All except HRA": when the Basic + DA of the salary is below the ceiling, the other regular components (conveyance,
 *  special and other allowances; not HRA, overtime or bonus) are added, up to the ceiling. At or above it nothing is added.
 */
export function pfWagesOf(st: StatutoryRule, w: { basicDa: number; contractBasicDa: number; others: number; marked: number }): number {
  const cap = (v: number) => (st.epfCeilingApplies && v > st.epfWageCeiling ? st.epfWageCeiling : v);
  if (st.epfWageBasis !== "All except HRA") return cap(w.basicDa + w.marked);
  if (w.contractBasicDa >= st.epfWageCeiling) return cap(w.basicDa);
  return Math.max(w.basicDa, Math.min(w.basicDa + w.others, st.epfWageCeiling));
}

/** halfYearGross: gross of the whole half-year, with the months still to come at the monthly salary (half-yearly states); without it, six months' salary. */
export function professionalTax(contractGross: number, month: number, slabs: PtSlab[], halfYearGross?: number): number {
  for (const s of slabs) {
    if (!s.months.includes(month)) continue;
    const income = s.basis === "Half-yearly" ? halfYearGross ?? r2(contractGross * 6) : contractGross;
    const inSlab = s.toAmount <= 0 ? income >= s.fromAmount : income >= s.fromAmount && income <= s.toAmount;
    if (inSlab) return month === 2 && s.febAmount > 0 ? s.febAmount : s.amount;
  }
  return 0;
}

export function annualTax(taxable: number, regime: "New" | "Old", tax: TaxRule): number {
  const slabs = tax.slabs.filter((s) => s.regime === regime).sort((a, b) => a.fromAmount - b.fromAmount);
  let yt = 0;
  for (const s of slabs) {
    if (taxable > s.fromAmount) {
      const top = s.toAmount > 0 && taxable > s.toAmount ? s.toAmount : taxable;
      yt += ((top - s.fromAmount) * s.ratePct) / 100;
    }
  }
  const limit = regime === "New" ? tax.rebateLimitNew : tax.rebateLimitOld;
  const maxRebate = regime === "New" ? tax.rebateMaxNew : tax.rebateMaxOld;
  if (taxable <= limit) yt -= Math.min(yt, maxRebate);
  return (yt * (100 + tax.cessPct)) / 100;
}

export function calculatePayroll(input: PayrollInput): PayrollResult {
  const { pay, statutory: st, calendarDays } = input;
  let a = input.attendance;
  const warnings: string[] = [];
  // maternity: when the woman is covered by ESI the benefit comes from ESI and the company pays nothing
  const matDays = input.maternity?.days ?? 0;
  let maternityPay = 0;
  if (matDays > 0) {
    const fullPay = pay.wageType === "Daily" ? r2(pay.dailyRate * 26) : r2(pay.basic + pay.da + pay.hra + pay.conveyance + pay.special);
    const byEsi = input.maternity!.paidBy === "ESI" || (input.maternity!.paidBy !== "Company" && fullPay > 0 && fullPay <= (input.isDisabled ? st.esiDisabilityCeiling : st.esiWageCeiling));
    if (!byEsi) {
      const div = divisorOf(input.wageBasis, calendarDays), before = paidDaysOf(a, calendarDays);
      a = { ...a, maternityPaid: matDays };
      const after = paidDaysOf(a, calendarDays);
      maternityPay = pay.wageType === "Daily" ? r2(pay.dailyRate * (after - before)) : r2(fullPay * (Math.min(after / div, 1) - Math.min(before / div, 1)));
    }
    warnings.push(`Maternity leave: ${matDays} ${matDays === 1 ? "day" : "days"}, ${byEsi ? "benefit paid by ESI, nothing from the company" : "paid by the company"}.`);
  }
  const paidDays = paidDaysOf(a, calendarDays);
  const divisor = divisorOf(input.wageBasis, calendarDays);

  let contractGross: number;
  let basic: number, da: number, hra: number, conveyance: number, special: number;
  let hourly: number;
  if (pay.wageType === "Daily") {
    contractGross = r2(pay.dailyRate * 26);
    basic = r2(pay.dailyRate * paidDays);
    da = hra = conveyance = special = 0;
    hourly = pay.dailyRate / 8;
  } else {
    contractGross = r2(pay.basic + pay.da + pay.hra + pay.conveyance + pay.special);
    const ratio = Math.min(paidDays / divisor, 1);
    [basic, da, hra, conveyance, special] = [pay.basic, pay.da, pay.hra, pay.conveyance, pay.special].map((x) => r2(x * ratio));
    hourly = (pay.basic + pay.da) / divisor / 8;
  }
  const otWages = r2(hourly * st.otRateMultiplier * a.otHours);
  const ratioPC = divisor > 0 ? Math.min(paidDays / divisor, 1) : 1;

  let otherEarn = 0, otherDed = 0, pfExtra = 0, pfOthers = 0, esiExcluded = 0, taxExcluded = 0, bonusExtra = 0, bonusExtraContract = 0;
  const breakup: string[] = [];
  const add = (c: ComponentDef, amount: number) => {
    if (c.type === "Deduction") {
      otherDed += amount;
    } else {
      otherEarn += amount;
      if (c.inPf) pfExtra += amount;
      if (!c.excludePf) pfOthers += amount;
      if (!c.inEsi) esiExcluded += amount;
      if (!c.taxable) taxExcluded += amount;
      if (c.inBonus) bonusExtra += amount;
    }
    breakup.push(`${c.code} ${amount}`);
  };

  for (const line of input.templateLines) {
    const c = line.component;
    if (c.calculation === "Monthly input") continue;
    const v = line.value ? line.value : c.defaultValue;
    let amt = v;
    if (c.calculation === "Percent of Basic") amt = (pay.basic * v) / 100;
    else if (c.calculation === "Percent of Basic + DA") amt = ((pay.basic + pay.da) * v) / 100;
    if (c.type === "Earning" && c.inBonus) bonusExtraContract += amt;
    if (c.prorate) amt = amt * ratioPC;
    amt = r2(amt);
    if (amt) add(c, amt);
  }
  for (const mi of input.monthlyInputs) add(mi.component, r2(mi.amount));
  // Bonus wages: salary = Basic + DA (+ components marked for bonus). Above the ceiling, bonus is worked
  // out as if the salary were the ceiling, so earned salary is scaled by ceiling / contract salary.
  let bonusWages = 0, bonusEligible = false;
  if (input.bonus) {
    const contractSalary = pay.wageType === "Daily" ? r2(pay.dailyRate * 26) : r2(pay.basic + pay.da + bonusExtraContract);
    const earnedSalary = r2(basic + da + bonusExtra);
    const ceiling = bonusCeiling(input.bonus.calcFloor, input.bonus.minimumWage);
    bonusEligible = contractSalary > 0 && contractSalary <= input.bonus.eligibilityLimit;
    if (bonusEligible) bonusWages = r2(contractSalary > ceiling ? (earnedSalary * ceiling) / contractSalary : earnedSalary);
  }
  // paid with the month's salary when the company chose monthly bonus (unless a bonus was typed for the month)
  if (input.bonus?.payMonthlyPct && input.bonus.payAs && bonusWages > 0 && !input.monthlyInputs.some((m) => m.component.code === input.bonus!.payAs!.code)) {
    add(input.bonus.payAs, r0((bonusWages * input.bonus.payMonthlyPct) / 100));
  }
  otherEarn = r2(otherEarn);
  otherDed = r2(otherDed);

  const gross = r2(basic + da + hra + conveyance + special + otWages + otherEarn);

  const contractBasicDa = pay.wageType === "Daily" ? contractGross : pay.basic + pay.da;
  const pfWages = pfWagesOf(st, { basicDa: basic + da, contractBasicDa, others: conveyance + special + pfOthers, marked: pfExtra });
  const epfEmployee = r0((pfWages * st.epfEmployeePct) / 100);
  const epfEmployer = r0((pfWages * st.epfEmployerPct) / 100);

  // ESI: eligibility on the contract rate, contribution on earned wages
  const cap = input.isDisabled ? st.esiDisabilityCeiling : st.esiWageCeiling;
  let esiEmployee = 0, esiEmployer = 0, esiWages = 0;
  if (contractGross > 0 && contractGross <= cap) {
    esiWages = r2(gross - esiExcluded);
    const avgDaily = paidDays > 0 ? r2(esiWages / paidDays) : 0;
    esiEmployee = Math.ceil(r2((esiWages * st.esiEmployeePct) / 100));
    esiEmployer = Math.ceil(r2((esiWages * st.esiEmployerPct) / 100));
    if (avgDaily > 0 && avgDaily <= st.esiExemptDailyWage) esiEmployee = 0;
  }

  const pt = input.manualPt != null ? input.manualPt : professionalTax(contractGross, input.month, input.ptSlabs, input.halfYearPrior != null ? r2(input.halfYearPrior + gross) : undefined);
  const inLwfMonth = st.lwfMonths.includes(input.month);
  const lwfEmployee = inLwfMonth ? st.lwfEmployee : 0;
  const lwfEmployer = inLwfMonth ? st.lwfEmployer : 0;

  // TDS: monthly projection x 12 (no year-to-date true-up)
  let tds: number;
  if (input.manualTds != null) {
    tds = input.manualTds;
  } else {
    const t = input.tax;
    const annual = (contractGross + otherEarn - taxExcluded) * 12;
    let taxable = annual - (input.taxRegime === "New" ? t.stdDeductionNew : t.stdDeductionOld);
    if (input.taxRegime === "Old") {
      taxable -= Math.min(input.declared80C, t.max80C);
      taxable -= input.otherDeclarations;
    }
    taxable = Math.max(taxable, 0);
    tds = r0(annualTax(taxable, input.taxRegime, t) / 12);
  }

  const statutoryTotal = epfEmployee + esiEmployee + pt + lwfEmployee + tds;
  // Payment of Wages: total deductions are capped (50% by default); recoveries use what is left.
  let available = Math.max(r2(r2((gross * st.maxDeductionPct) / 100) - statutoryTotal), 0);
  let advanceDeduction = 0, fineDeduction = 0;
  const recoveries: { id: number; amount: number }[] = [];
  const fineCap = r2(gross * 0.03); // fines may not exceed 3% of wages
  for (const adv of input.advances) {
    if (adv.balance <= 0) continue;
    let amt = Math.min(adv.installment > 0 ? adv.installment : adv.balance, adv.balance, available);
    if (adv.kind === "Fine") {
      const room = Math.max(fineCap - fineDeduction, 0);
      if (amt > room) {
        warnings.push(`Fine limited to 3% of wages (Rs ${fineCap}).`);
        amt = room;
      }
    }
    amt = r2(amt);
    if (amt <= 0) continue;
    available = r2(available - amt);
    if (adv.kind === "Fine" || adv.kind === "Damage") fineDeduction += amt;
    else advanceDeduction += amt;
    recoveries.push({ id: adv.id, amount: amt });
  }
  if (input.advances.some((x) => x.balance > 0) && available <= 0) {
    warnings.push("Recovery limited by the 50% deduction cap.");
  }

  const totalDeductions = r2(statutoryTotal + advanceDeduction + fineDeduction + otherDed);
  const netPay = r2(gross - totalDeductions);
  const ctc = r2(gross + epfEmployer + esiEmployer + lwfEmployer);
  if (netPay < 0) warnings.push("Net pay is negative. Check deductions.");

  return {
    paidDays, divisor, contractGross, basic, da, hra, conveyance, special, otWages,
    otherEarnings: otherEarn, gross, pfWages: r2(pfWages), esiWages,
    epfEmployee, esiEmployee, pt, lwfEmployee, tds,
    advanceDeduction: r2(advanceDeduction), fineDeduction: r2(fineDeduction), otherDeductions: otherDed,
    totalDeductions, netPay, epfEmployer, esiEmployer, lwfEmployer, ctc,
    componentBreakup: breakup.join(", "), bonusWages, bonusEligible, maternityDays: matDays, maternityPay, recoveries, warnings,
  };
}
