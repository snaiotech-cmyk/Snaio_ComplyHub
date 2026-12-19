/**
 * Document builders: plain data in, DocModel out. Form numbers come from the form-number master
 * (per state), so each site block prints its own state's form and rules.
 */
import { dmy, monthLabel, rupeesInWords } from "../format";
import { getDocDef } from "../docs";
import { r0, r2 } from "../payroll/round";
import type { Letterhead } from "../services/snapshot";
import type { DocModel, DocSection, Cell } from "./model";
import { safeFile } from "./model";
import { employmentRegister, formXxiv, musterRoll, overtimeRegister, wageRegister, wageSlips } from "./clra";
import { accidentBook, advancesRegister, bonusMonth, bonusYear, equalRemuneration, maternityMuster } from "./official";
import { bonusFormD, lwfFormD, ptReturn } from "./returns";
import type { Accident, AdvanceLine, FormResolver, Maternity, Recovery, RegRow } from "./types";

export interface BuildCtx {
  rows: RegRow[];
  lh: Letterhead;
  forms: FormResolver;
  /** e.g. "Dec 2026, 6 sites" */
  label: string;
  recoveries?: Recovery[];
  /** advances, damages and fines given or recovered in each site-month (Form XXIX) */
  advanceLines?: AdvanceLine[];
  /** overtime marked day by day (Form XXIII dates, Form XXVI hours) */
  otDays?: { empCode: string; siteCode: string; day: string; hours: number }[];
  /** exit reason by "employee code|site code" (Form XIII) */
  exitReasons?: Record<string, string>;
  /** half-yearly profession tax slabs and department names (Forms 14 and 15) */
  ptSlabs?: { from: number; to: number; tax: number }[];
  departments?: Record<number, string>;
  accidents?: Accident[];
  maternity?: Maternity[];
  /** our account the salaries are paid from (bank sheet) */
  debitAccount?: string;
  /** bonus % declared (Form C / D); defaults to the minimum */
  bonusPct?: number;
  /** financial year start (Form C / D), e.g. 2026 for 2026-27 */
  fy?: number;
  /** half-year, e.g. { year: 2026, half: 2 } for Jul-Dec 2026 */
  half?: { year: number; half: 1 | 2 };
  /** calendar year (LWF) */
  year?: number;
  /** min bonus amount for an eligible worker (section 10: Rs 100) */
  bonusMinAmount?: number;
}

const sum = (rows: RegRow[], f: (r: RegRow) => number) => r2(rows.reduce((s, r) => s + (f(r) || 0), 0));
const n2 = (v: number) => r2(v);

export function groupBy<T>(xs: T[], key: (x: T) => string): Map<string, T[]> {
  const m = new Map<string, T[]>();
  for (const x of xs) {
    const k = key(x);
    if (!m.has(k)) m.set(k, []);
    m.get(k)!.push(x);
  }
  return m;
}

export function contractorMeta(lh: Letterhead, r: RegRow, period?: string): [string, Cell][] {
  return [
    ["Name and address of contractor", `${lh.name}${lh.address ? `, ${lh.address}` : ""}`],
    ["Licence no", [lh.raw.contractorLicenceNo, r.site.licenceNo].filter(Boolean).join(" / ")],
    ["Name and address of principal employer", `${r.client.name}${r.client.address ? `, ${r.client.address}` : ""}`],
    ["Nature and location of work", `${r.site.natureOfWork || r.client.natureOfWork || r.pl.designation}, ${r.site.name}${r.site.address ? `, ${r.site.address}` : ""} (${r.site.state})`],
    ...(period ? [["Wage period", period] as [string, Cell]] : []),
    ["PF code / ESI code", `${lh.raw.pfCode ?? ""} / ${lh.raw.esiCode ?? ""}`],
  ];
}

const doc = (key: string, ctx: BuildCtx, sections: DocSection[], extra: Partial<DocModel> = {}): DocModel => {
  const def = getDocDef(key);
  const title = def?.name ?? key;
  return {
    key, title, orientation: "landscape", letterhead: ctx.lh, sections, fileName: safeFile(`${key}-${ctx.label}`), ...extra,
  };
};

export const periodLabel = (r: RegRow) => monthLabel(r.year, r.month);
export const bySiteMonth = (rows: RegRow[]) => [...groupBy(rows, (r) => r.periodKey).values()];
export const ageOn = (dob: string, on: string) => (dob ? Math.floor((Date.parse(on) - Date.parse(dob)) / 31557600000) : "");

export function duesSummary(rows: RegRow[]) {
  return {
    pf: sum(rows, (r) => r.pay.epfEmployee + r.pay.epfEmployer), esi: sum(rows, (r) => r.pay.esiEmployee + r.pay.esiEmployer), pt: sum(rows, (r) => r.pay.pt),
    lwf: sum(rows, (r) => r.pay.lwfEmployee + r.pay.lwfEmployer), tds: sum(rows, (r) => r.pay.tds), gross: sum(rows, (r) => r.pay.gross), net: sum(rows, (r) => r.pay.netPay),
  };
}

export function statutoryDues(ctx: BuildCtx, clm = false): DocModel {
  const blocks = bySiteMonth(ctx.rows);
  const t = duesSummary(ctx.rows);
  const columns = [{ label: "Month" }, { label: "Site" }, { label: "State" }, { label: "Client" }, { label: "Workers", num: true, dp: 0 }, { label: "Gross", num: true },
    { label: "PF (EE+ER)", num: true }, { label: "ESI (EE+ER)", num: true }, { label: "PT", num: true }, { label: "LWF (EE+ER)", num: true }, { label: "TDS", num: true }, { label: "Net pay", num: true },
    ...(clm ? [{ label: "Status" }, { label: "Missing UAN", num: true, dp: 0 }, { label: "Missing ESI", num: true, dp: 0 }] : [])];
  return doc(clm ? "clm-pack" : "statutory-dues", ctx, [{
    title: clm ? "Client audit pack: compliance summary" : "Statutory dues summary", signature: true,
    paragraphs: ["PF and ESI are due by the 15th of the next month, TDS by the 7th, LWF and PT as per state rules."],
    table: {
      columns,
      rows: blocks.map((b) => {
        const s = duesSummary(b);
        const r = b[0];
        return [monthLabel(r.year, r.month, true), r.site.name, r.site.state, r.client.name, b.length, s.gross, s.pf, s.esi, s.pt, s.lwf, s.tds, s.net,
          ...(clm ? [r.status, b.filter((x) => x.pay.epfEmployee > 0 && !x.emp.uan).length, b.filter((x) => x.pay.esiWages > 0 && !x.emp.esiNo).length] : [])];
      }),
      footer: ["Total", "", "", "", ctx.rows.length, t.gross, t.pf, t.esi, t.pt, t.lwf, t.tds, t.net, ...(clm ? ["", null, null] : [])],
    },
  }]);
}

// ---------------------------------------------------------------- Bank salary sheet
/** Letter to the bank on the company letterhead with every worker's account and net pay, signed by the authorised signatory. */
export function bankSheet(ctx: BuildCtx): DocModel {
  const due = ctx.rows.filter((r) => r.pay.netPay > 0);
  const ok = due.filter((r) => r.emp.account && r.emp.ifsc), left = due.filter((r) => !r.emp.account || !r.emp.ifsc);
  const total = r2(ok.reduce((s, r) => s + r.pay.netPay, 0));
  const months = [...new Set(due.map((r) => monthLabel(r.year, r.month)))].join(", ");
  const sections: DocSection[] = [{
    title: `Salary payment for ${months || ctx.label}`, signature: true,
    meta: [["To", "The Branch Manager"], ["Date", dmy(new Date().toISOString().slice(0, 10))], ["Subject", `Salary transfer to ${ok.length} employees for ${months || ctx.label}`], ["Our account to debit", ctx.debitAccount || ""], ["Employees", ok.length]],
    paragraphs: ["Dear Sir / Madam,", `Please debit our account and credit the salaries below to the employees' accounts. Total: Rs ${total.toLocaleString("en-IN", { minimumFractionDigits: 2 })} (${rupeesInWords(total)}).`],
    table: {
      columns: [{ label: "S.No", num: true, dp: 0 }, { label: "Employee ID" }, { label: "Name" }, { label: "Bank" }, { label: "Account number" }, { label: "IFSC" }, { label: "Net salary (Rs)", num: true }],
      rows: ok.map((r, i) => [i + 1, r.emp.code, r.emp.name, r.emp.bankName, r.emp.account, r.emp.ifsc, r.pay.netPay]),
      footer: ["", "", "Total", "", "", "", total], empty: "No salary to pay in this selection",
    },
  }];
  return doc("bank-sheet", ctx, sections, {
    orientation: "portrait",
    notes: left.length ? [`Left out, no account number or IFSC in the employee master: ${left.map((r) => `${r.emp.code} ${r.emp.name}`).join(", ")}.`] : undefined,
  });
}

// ---------------------------------------------------------------- Payment of Bonus Forms C and D
export interface BonusLine {
  code: string; name: string; father: string; designation: string; over15: boolean; daysWorked: number; bonusWages: number;
  eligible: boolean; payable: number; advancePaid: number; net: number;
}

/** Bonus per worker for the accounting year: % of bonus wages, at least Rs 100 for an eligible worker with 30+ days. */
export function bonusLines(ctx: BuildCtx): BonusLine[] {
  const pct = ctx.bonusPct ?? 8.33;
  const minAmt = ctx.bonusMinAmount ?? 100;
  const fyStart = `${ctx.fy ?? new Date().getFullYear()}-04-01`;
  return [...groupBy(ctx.rows, (r) => r.emp.code).values()].map((rs) => {
    const r = rs[rs.length - 1];
    const daysWorked = r2(rs.reduce((s, x) => s + (x.att ? x.att.worked + x.att.holidays + x.att.cl + x.att.sl + x.att.el + (x.att.cl + x.att.sl + x.att.el > 0 ? 0 : x.att.paidLeave) : x.pay.paidDays), 0));
    const bonusWages = sum(rs.filter((x) => x.pay.bonusEligible), (x) => x.pay.bonusWages);
    const eligible = rs.some((x) => x.pay.bonusEligible) && daysWorked >= 30;
    const payable = eligible ? Math.max(r0((bonusWages * pct) / 100), minAmt) : 0;
    // bonus already paid monthly as a pay component (code BON)
    const advancePaid = r2(rs.reduce((s, x) => s + Number((x.pay.componentBreakup.match(/\bBON (-?[\d.]+)/) ?? [])[1] ?? 0), 0));
    const age = ageOn(r.emp.dob, fyStart);
    return {
      code: r.emp.code, name: r.emp.name, father: r.emp.father, designation: r.pl.designation, over15: age === "" ? true : age >= 15,
      daysWorked, bonusWages, eligible, payable, advancePaid, net: r2(Math.max(payable - advancePaid, 0)),
    };
  }).sort((a, b) => a.code.localeCompare(b.code));
}

export const PERIOD_BUILDERS: Record<string, (ctx: BuildCtx) => DocModel> = {
  "wage-register": wageRegister, "wage-slips": wageSlips, "muster-roll": musterRoll, "employment-register": employmentRegister,
  "deductions-register": advancesRegister, "overtime-register": overtimeRegister, "statutory-dues": (c) => statutoryDues(c), "bank-sheet": bankSheet, "clm-pack": (c) => statutoryDues(c, true),
  "er-form-d": equalRemuneration, "esi-form-11": accidentBook, "maternity-form-a": maternityMuster, "form-xxiv": formXxiv,
  "bonus-form-c": bonusYear, "bonus-form-c-month": bonusMonth, "bonus-form-d": bonusFormD, "lwf-form-d": lwfFormD, "pt-return": ptReturn,
};
