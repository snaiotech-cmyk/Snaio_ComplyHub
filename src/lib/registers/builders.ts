/**
 * Document builders: plain data in, DocModel out. Form numbers come from the form-number master
 * (per state), so each site block prints its own state's form and rules.
 */
import { daysInMonth } from "../attendance";
import { dmy, monthLabel, rupeesInWords } from "../format";
import { getDocDef } from "../docs";
import { r0, r2 } from "../payroll/round";
import type { Letterhead } from "../services/snapshot";
import type { DocModel, DocSection, Cell } from "./model";
import { safeFile } from "./model";
import type { Accident, FormResolver, Maternity, Recovery, RegRow } from "./types";

export interface BuildCtx {
  rows: RegRow[];
  lh: Letterhead;
  forms: FormResolver;
  /** e.g. "Dec 2026, 6 sites" */
  label: string;
  recoveries?: Recovery[];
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

function head(forms: FormResolver, key: string, state?: string): Pick<DocSection, "formNo" | "title" | "subtitle"> {
  const f = forms(key, state);
  return { formNo: f.formNo, title: f.title, subtitle: [f.actName, f.ruleRef].filter(Boolean).join(", ") };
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
const ageOn = (dob: string, on: string) => (dob ? Math.floor((Date.parse(on) - Date.parse(dob)) / 31557600000) : "");

// ---------------------------------------------------------------- CLRA registers
export function wageRegister(ctx: BuildCtx): DocModel {
  const sections: DocSection[] = bySiteMonth(ctx.rows).map((block) => {
    const r0w = block[0];
    return {
      newPage: true, ...head(ctx.forms, "wage-register", r0w.site.state), meta: contractorMeta(ctx.lh, r0w, periodLabel(r0w)), signature: true,
      table: {
        columns: [
          { label: "S.No", num: true, dp: 0 }, { label: "Emp ID" }, { label: "Name" }, { label: "Designation" }, { label: "Days worked", num: true, dp: 1 },
          { label: "Paid days", num: true, dp: 1 }, { label: "Basic", num: true }, { label: "DA", num: true }, { label: "HRA", num: true },
          { label: "Other allow.", num: true }, { label: "OT wages", num: true }, { label: "Gross", num: true }, { label: "PF", num: true, dp: 0 },
          { label: "ESI", num: true, dp: 0 }, { label: "PT", num: true, dp: 0 }, { label: "LWF", num: true, dp: 0 }, { label: "TDS", num: true, dp: 0 },
          { label: "Adv/fine", num: true }, { label: "Other ded.", num: true }, { label: "Total ded.", num: true }, { label: "Net paid", num: true },
          { label: "Signature / bank ref" },
        ],
        rows: block.map((r, i) => [
          i + 1, r.emp.code, r.emp.name, r.pl.designation, r.att?.worked ?? null, r.pay.paidDays, r.pay.basic, r.pay.da, r.pay.hra,
          n2(r.pay.conveyance + r.pay.special + r.pay.otherEarnings), r.pay.otWages, r.pay.gross, r.pay.epfEmployee, r.pay.esiEmployee, r.pay.pt,
          r.pay.lwfEmployee, r.pay.tds, n2(r.pay.advanceDeduction + r.pay.fineDeduction), r.pay.otherDeductions, r.pay.totalDeductions, r.pay.netPay, r.pay.paymentRef,
        ]),
        footer: ["", "Total", `${block.length} workers`, "", null, null, sum(block, (r) => r.pay.basic), sum(block, (r) => r.pay.da), sum(block, (r) => r.pay.hra),
          sum(block, (r) => r.pay.conveyance + r.pay.special + r.pay.otherEarnings), sum(block, (r) => r.pay.otWages), sum(block, (r) => r.pay.gross),
          sum(block, (r) => r.pay.epfEmployee), sum(block, (r) => r.pay.esiEmployee), sum(block, (r) => r.pay.pt), sum(block, (r) => r.pay.lwfEmployee),
          sum(block, (r) => r.pay.tds), sum(block, (r) => r.pay.advanceDeduction + r.pay.fineDeduction), sum(block, (r) => r.pay.otherDeductions),
          sum(block, (r) => r.pay.totalDeductions), sum(block, (r) => r.pay.netPay), ""],
      },
    };
  });
  return doc("wage-register", ctx, sections);
}

export function wageSlips(ctx: BuildCtx): DocModel {
  const sections: DocSection[] = ctx.rows.map((r) => {
    const f = ctx.forms("wage-slips", r.site.state);
    return {
      compact: true, formNo: `${f.formNo} - Wage slip`, subtitle: f.actName,
      meta: [
        ["Wage period", periodLabel(r)], ["Name", `${r.emp.name} (${r.emp.code})`], ["Father / spouse", r.emp.father], ["Designation", r.pl.designation],
        ["Site", `${r.site.name}, ${r.site.state}`], ["Principal employer", r.client.name], ["UAN / ESI", `${r.emp.uan || "-"} / ${r.emp.esiNo || "-"}`],
        ["Days worked / paid / LOP", `${r.att?.worked ?? "-"} / ${r.pay.paidDays} / ${r.att?.lop ?? 0}`],
        ["Rate of wages", r.pl.wageType === "Daily" ? `Rs ${r.pl.dailyRate}/day` : `Rs ${r2(r.pl.basic + r.pl.da)} (Basic + DA) per month`],
        ["Bank", `${r.emp.bankName || "-"} ${r.emp.account ? `xxxx${r.emp.account.slice(-4)}` : ""}`],
      ],
      table: {
        columns: [{ label: "Earnings" }, { label: "Rs", num: true }, { label: "Deductions" }, { label: "Rs", num: true }],
        rows: [
          ["Basic", r.pay.basic, "Provident fund", r.pay.epfEmployee], ["DA", r.pay.da, "ESI", r.pay.esiEmployee],
          ["HRA", r.pay.hra, "Professional tax", r.pay.pt], ["Conveyance", r.pay.conveyance, "LWF", r.pay.lwfEmployee],
          ["Special allowance", r.pay.special, "TDS", r.pay.tds], [`Overtime (${r.pay.otHours} hrs)`, r.pay.otWages, "Advance / fine", n2(r.pay.advanceDeduction + r.pay.fineDeduction)],
          ["Other earnings", r.pay.otherEarnings, "Other deductions", r.pay.otherDeductions],
        ],
        footer: ["Gross", r.pay.gross, "Total deductions", r.pay.totalDeductions],
      },
      paragraphs: [`Net pay: Rs ${r.pay.netPay.toLocaleString("en-IN", { minimumFractionDigits: 2 })} (${rupeesInWords(r.pay.netPay)})${r.pay.componentBreakup ? `   (components: ${r.pay.componentBreakup})` : ""}`],
    };
  });
  return doc("wage-slips", ctx, sections, { orientation: "portrait" });
}

export function musterRoll(ctx: BuildCtx): DocModel {
  const sections: DocSection[] = bySiteMonth(ctx.rows).map((block) => {
    const r0w = block[0];
    const days = daysInMonth(r0w.year, r0w.month);
    return {
      newPage: true, ...head(ctx.forms, "muster-roll", r0w.site.state), meta: contractorMeta(ctx.lh, r0w, periodLabel(r0w)), signature: true,
      table: {
        columns: [{ label: "Emp ID" }, { label: "Name" }, { label: "Sex" }, ...Array.from({ length: days }, (_, i) => ({ label: String(i + 1) })), { label: "Paid days", num: true, dp: 1 }, { label: "Remarks" }],
        rows: block.map((r) => [r.emp.code, r.emp.name, r.emp.gender?.[0] ?? "", ...Array.from({ length: days }, (_, i) => r.muster[i] ?? ""), r.pay.paidDays, r.att?.remarks ?? ""]),
      },
      paragraphs: ["P present, WO weekly off, PH paid holiday, CL/SL/EL leave, L paid leave, A absent (loss of pay), - not employed. Built from the month totals, the site's weekly off day and the holiday calendar."],
    };
  });
  return doc("muster-roll", ctx, sections);
}

export function employmentRegister(ctx: BuildCtx): DocModel {
  const sites = groupBy(ctx.rows, (r) => r.site.code);
  const sections: DocSection[] = [...sites.values()].map((rows) => {
    // one line per worker even when several months are selected
    const seen = new Map<string, RegRow>();
    for (const r of rows) seen.set(r.emp.code, r);
    const list = [...seen.values()].sort((a, b) => a.emp.code.localeCompare(b.emp.code));
    const r0w = rows[0];
    return {
      newPage: true, ...head(ctx.forms, "employment-register", r0w.site.state), meta: contractorMeta(ctx.lh, r0w), signature: true,
      table: {
        columns: [{ label: "S.No", num: true, dp: 0 }, { label: "Name and surname" }, { label: "Age and sex" }, { label: "Father's / husband's name" },
          { label: "Nature of employment / designation" }, { label: "Permanent home address" }, { label: "Local address" }, { label: "Date of commencement" },
          { label: "Date of termination" }, { label: "Reasons for termination" }, { label: "UAN / ESI" }, { label: "Remarks" }],
        rows: list.map((r, i) => [i + 1, `${r.emp.name} (${r.emp.code})`, `${ageOn(r.emp.dob, `${r.year}-${String(r.month).padStart(2, "0")}-01`)} / ${r.emp.gender?.[0] ?? ""}`,
          r.emp.father, r.pl.designation, r.emp.permanentAddress, r.emp.localAddress, dmy(r.pl.doj), dmy(r.pl.doe), "", `${r.emp.uan} / ${r.emp.esiNo}`, ""]),
      },
    };
  });
  return doc("employment-register", ctx, sections);
}

export function deductionsRegister(ctx: BuildCtx): DocModel {
  const states = [...new Set(ctx.rows.map((r) => r.site.state))];
  const rec = ctx.recoveries ?? [];
  const other = ctx.rows.filter((r) => r.pay.otherDeductions > 0);
  const rows: Cell[][] = [
    ...rec.map((x, i) => [i + 1, `${x.empName} (${x.empCode})`, x.siteCode, x.month, x.kind, dmy(x.date), x.reason, x.kind === "Fine" || x.kind === "Damage" ? (x.showCause ? "Yes" : "No") : "-", x.total, x.recovered, x.balance] as Cell[]),
    ...other.map((r, i) => [rec.length + i + 1, `${r.emp.name} (${r.emp.code})`, r.site.code, monthLabel(r.year, r.month, true), "Other deduction", "", r.pay.componentBreakup, "-", r.pay.otherDeductions, r.pay.otherDeductions, 0] as Cell[]),
  ];
  return doc("deductions-register", ctx, [{
    ...head(ctx.forms, "deductions-register", states.length === 1 ? states[0] : undefined), signature: true,
    meta: [["Contractor", ctx.lh.name], ["Period", ctx.label]],
    table: {
      columns: [{ label: "S.No", num: true, dp: 0 }, { label: "Name" }, { label: "Site" }, { label: "Month" }, { label: "Type" }, { label: "Date" }, { label: "Particulars" },
        { label: "Show cause given" }, { label: "Total amount", num: true }, { label: "Recovered", num: true }, { label: "Balance", num: true }],
      rows,
    },
  }]);
}

export function overtimeRegister(ctx: BuildCtx): DocModel {
  const ot = ctx.rows.filter((r) => r.pay.otHours > 0);
  const states = [...new Set(ctx.rows.map((r) => r.site.state))];
  return doc("overtime-register", ctx, [{
    ...head(ctx.forms, "overtime-register", states.length === 1 ? states[0] : undefined), signature: true, meta: [["Contractor", ctx.lh.name], ["Period", ctx.label]],
    table: {
      columns: [{ label: "S.No", num: true, dp: 0 }, { label: "Name" }, { label: "Site" }, { label: "Designation" }, { label: "Month" }, { label: "Total OT hours", num: true, dp: 1 },
        { label: "Normal rate per hour", num: true }, { label: "OT rate per hour", num: true }, { label: "OT earnings", num: true }, { label: "Date paid" }],
      rows: ot.map((r, i) => [i + 1, `${r.emp.name} (${r.emp.code})`, r.site.code, r.pl.designation, monthLabel(r.year, r.month, true), r.pay.otHours,
        n2(r.pay.otWages / r.pay.otHours / 2), n2(r.pay.otWages / r.pay.otHours), r.pay.otWages, dmy(r.pay.paymentDate)]),
    },
  }]);
}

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

// ---------------------------------------------------------------- Form XXIV (half-yearly return, CLRA)
export function formXxiv(ctx: BuildCtx): DocModel {
  const h = ctx.half;
  const halfLabel = h ? (h.half === 1 ? `January to June ${h.year}` : `July to December ${h.year}`) : ctx.label;
  const sections: DocSection[] = [...groupBy(ctx.rows, (r) => r.site.code).values()].map((rows) => {
    const r0w = rows[0];
    const months = [...groupBy(rows, (r) => `${r.year}-${String(r.month).padStart(2, "0")}`).entries()].sort(([a], [b]) => a.localeCompare(b));
    const headcount = (rs: RegRow[], g?: string) => new Set(rs.filter((r) => !g || (r.emp.gender || "").startsWith(g)).map((r) => r.emp.code)).size;
    const maxMen = Math.max(0, ...months.map(([, rs]) => headcount(rs, "M")));
    const maxWomen = Math.max(0, ...months.map(([, rs]) => headcount(rs, "F")));
    const maxAll = Math.max(0, ...months.map(([, rs]) => headcount(rs)));
    const workingDays = months.reduce((s, [, rs]) => s + Math.max(0, ...rs.map((r) => r.att?.worked ?? 0)), 0);
    return {
      newPage: true, ...head(ctx.forms, "form-xxiv", r0w.site.state), signature: true,
      meta: [["Half-year ending", halfLabel]],
      kv: [
        ["1. Name and address of the contractor", `${ctx.lh.name}${ctx.lh.address ? `, ${ctx.lh.address}` : ""}`],
        ["2. Name and address of the establishment / principal employer", `${r0w.client.name}${r0w.client.address ? `, ${r0w.client.address}` : ""}`],
        ["3. Nature of work and location", `${r0w.site.natureOfWork || r0w.client.natureOfWork || "-"}, ${r0w.site.name}${r0w.site.address ? `, ${r0w.site.address}` : ""}`],
        ["4. Licence number and validity", `${[ctx.lh.raw.contractorLicenceNo, r0w.site.licenceNo].filter(Boolean).join(" / ") || "-"}${ctx.lh.raw.licenceValidTill ? `, valid till ${dmy(ctx.lh.raw.licenceValidTill)}` : ""}`],
        ["5. Duration of the contract", `${dmy(r0w.client.contractStart) || "-"} to ${dmy(r0w.client.contractEnd) || "-"}${r0w.client.contractNo ? ` (contract ${r0w.client.contractNo})` : ""}`],
        ["6. Number of days the contractor's establishment worked in the half-year", workingDays],
        ["7. Maximum number of contract labour employed on any day: men / women / total", `${maxMen} / ${maxWomen} / ${maxAll} (children: nil)`],
        ["8. Daily hours of work and spread over", "8 hours a day (fill in if different)"],
        ["9. Weekly holiday observed and on which day", `Yes, ${r0w.site.weeklyOffDay}`],
        ["10. Number of man-days worked", sum(rows, (r) => r.att?.worked ?? 0)],
        ["11. Amount of wages paid (gross)", sum(rows, (r) => r.pay.gross)],
        ["12. Amount of deductions from wages", sum(rows, (r) => r.pay.totalDeductions)],
        ["13. Overtime wages paid", sum(rows, (r) => r.pay.otWages)],
        ["14. Whether wage slips were issued", "Yes"],
        ["15. Whether employment cards were issued", "Yes"],
      ],
      table: {
        columns: [{ label: "Month" }, { label: "Workers", num: true, dp: 0 }, { label: "Men", num: true, dp: 0 }, { label: "Women", num: true, dp: 0 },
          { label: "Man-days worked", num: true, dp: 1 }, { label: "Gross wages", num: true }, { label: "Deductions", num: true }, { label: "Net paid", num: true }, { label: "OT wages", num: true }],
        rows: months.map(([k, rs]) => [monthLabel(Number(k.slice(0, 4)), Number(k.slice(5, 7))), headcount(rs), headcount(rs, "M"), headcount(rs, "F"),
          sum(rs, (r) => r.att?.worked ?? 0), sum(rs, (r) => r.pay.gross), sum(rs, (r) => r.pay.totalDeductions), sum(rs, (r) => r.pay.netPay), sum(rs, (r) => r.pay.otWages)]),
      },
    };
  });
  return doc("form-xxiv", { ...ctx, label: halfLabel }, sections.length ? sections : [{ ...head(ctx.forms, "form-xxiv"), paragraphs: ["No payroll in this half-year."] }], { orientation: "portrait" });
}

// ---------------------------------------------------------------- Equal Remuneration Form D
export function erFormD(ctx: BuildCtx): DocModel {
  const workers = new Map<string, RegRow>();
  for (const r of ctx.rows) workers.set(`${r.emp.code}|${r.site.code}`, r);
  const list = [...workers.values()];
  const isF = (r: RegRow) => (r.emp.gender || "").startsWith("F");
  const groups = [...groupBy(list, (r) => `${r.pl.designation}|${r.pl.skill}`).entries()].sort(([a], [b]) => a.localeCompare(b));
  const rate = (rs: RegRow[]) => {
    if (!rs.length) return "-";
    const v = rs.map((r) => (r.pl.wageType === "Daily" ? r2(r.pl.dailyRate * 26) : r2(r.pl.basic + r.pl.da + r.pl.hra + r.pl.conveyance + r.pl.special)));
    const lo = Math.min(...v), hi = Math.max(...v);
    return lo === hi ? `Rs ${lo}` : `Rs ${lo} - ${hi}`;
  };
  const avg = (rs: RegRow[], f: (r: RegRow) => number) => (rs.length ? r2(rs.reduce((s, r) => s + f(r), 0) / rs.length) : 0);
  return doc("er-form-d", ctx, [{
    ...head(ctx.forms, "er-form-d"), signature: true,
    meta: [["Name and address of the establishment", `${ctx.lh.name}${ctx.lh.address ? `, ${ctx.lh.address}` : ""}`], ["Period", ctx.label],
      ["Total number of workers employed", list.length], ["Men / women", `${list.filter((r) => !isF(r)).length} / ${list.filter(isF).length}`]],
    table: {
      columns: [{ label: "Category of workers" }, { label: "Brief description of work" }, { label: "Men employed", num: true, dp: 0 }, { label: "Women employed", num: true, dp: 0 },
        { label: "Rate of remuneration: men (per month)" }, { label: "Rate of remuneration: women (per month)" }, { label: "Basic wage (avg)", num: true },
        { label: "DA (avg)", num: true }, { label: "HRA (avg)", num: true }, { label: "Other allowances (avg)", num: true }, { label: "Cash value of concessional supply", num: true }],
      rows: groups.map(([k, rs]) => {
        const [des, skill] = k.split("|");
        const men = rs.filter((r) => !isF(r)), women = rs.filter(isF);
        return [skill, des, men.length, women.length, rate(men), rate(women), avg(rs, (r) => (r.pl.wageType === "Daily" ? r.pl.dailyRate * 26 : r.pl.basic)),
          avg(rs, (r) => r.pl.da), avg(rs, (r) => r.pl.hra), avg(rs, (r) => r.pl.conveyance + r.pl.special), 0];
      }),
    },
    paragraphs: ["Men and women doing the same work are paid at the same rate unless a difference is shown above with its reason in Remarks."],
  }]);
}

// ---------------------------------------------------------------- ESI Form 11 (accident book)
export function esiForm11(ctx: BuildCtx): DocModel {
  const acc = ctx.accidents ?? [];
  return doc("esi-form-11", ctx, [{
    ...head(ctx.forms, "esi-form-11"), signature: true,
    meta: [["Name and address of employer", `${ctx.lh.name}${ctx.lh.address ? `, ${ctx.lh.address}` : ""}`], ["ESI employer code", ctx.lh.raw.esiCode ?? ""], ["Period", ctx.label]],
    table: {
      columns: [{ label: "S.No", num: true, dp: 0 }, { label: "Date and time of accident" }, { label: "Name and insurance no. of injured person" }, { label: "Sex" }, { label: "Age" },
        { label: "Shift, department and occupation" }, { label: "Place of accident" }, { label: "Cause of injury" }, { label: "Nature of injury" },
        { label: "What exactly was the injured person doing" }, { label: "Names of witnesses" }, { label: "Reported to ESIC on" }, { label: "Remarks" }],
      rows: acc.map((a, i) => [i + 1, `${dmy(a.date)} ${a.time}`.trim(), `${a.empName} (${a.empCode}), IP ${a.esiNo || "-"}`, a.gender?.[0] ?? "", ageOn(a.dob, a.date),
        [a.shiftDepartment, a.designation].filter(Boolean).join(", "), `${a.place} (${a.siteCode})`, a.cause, a.injury, a.activity, a.witnesses, dmy(a.reportedOn), a.remarks]),
      empty: "NIL: no accidents recorded in this period",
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
    meta: [["To", "The Branch Manager"], ["Date", dmy(new Date().toISOString().slice(0, 10))], ["Our account to debit", ctx.debitAccount || ""], ["Employees", ok.length]],
    paragraphs: [`Please debit our account and credit the salaries below to the employees' accounts. Total: Rs ${total.toLocaleString("en-IN", { minimumFractionDigits: 2 })} (${rupeesInWords(total)}).`],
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

// ---------------------------------------------------------------- Maternity Benefit Form A
export function maternityFormA(ctx: BuildCtx): DocModel {
  const women = new Map<string, RegRow[]>();
  for (const r of ctx.rows) if ((r.emp.gender || "").startsWith("F")) {
    const k = `${r.emp.code}|${r.site.code}`;
    if (!women.has(k)) women.set(k, []);
    women.get(k)!.push(r);
  }
  const mat = ctx.maternity ?? [];
  const pay = (d: string, a: number) => (d || a ? `${dmy(d)} Rs ${a}` : "");
  return doc("maternity-form-a", ctx, [{
    ...head(ctx.forms, "maternity-form-a"), signature: true,
    meta: [["Name of establishment", ctx.lh.name], ["Period", ctx.label], ["Women workers", women.size]],
    table: {
      columns: [{ label: "S.No", num: true, dp: 0 }, { label: "Name of woman and father's / husband's name" }, { label: "Date of appointment" }, { label: "Nature of work" },
        { label: "Months employed (paid days)" }, { label: "Date of notice (s. 6)" }, { label: "Date of discharge / dismissal" }, { label: "Proof of pregnancy produced on" },
        { label: "Date of birth of child / event" }, { label: "Proof of event produced on" }, { label: "Leave from - to" }, { label: "Benefit paid in advance (date, Rs)" },
        { label: "Subsequent payment (date, Rs)" }, { label: "Medical bonus (date, Rs)" }, { label: "Nominee" }, { label: "Remarks" }],
      rows: [...women.values()].map((rs, i) => {
        const r = rs[0];
        const m = mat.find((x) => x.empCode === r.emp.code && x.siteCode === r.site.code);
        return [i + 1, `${r.emp.name} (${r.emp.code}), ${r.emp.father}`, dmy(r.pl.doj), r.pl.designation,
          rs.map((x) => `${monthLabel(x.year, x.month, true)}: ${x.pay.paidDays}`).join("; "), dmy(m?.noticeDate), dmy(m?.dischargeDate || r.pl.doe),
          dmy(m?.proofOfPregnancyDate), m ? `${m.eventType} ${dmy(m.eventDate)}` : "", dmy(m?.proofOfEventDate), m ? `${dmy(m.leaveFrom)} - ${dmy(m.leaveTo)}` : "",
          m ? pay(m.advancePaidOn, m.advanceAmount) : "", m ? pay(m.balancePaidOn, m.balanceAmount) : "", m ? pay(m.medicalBonusPaidOn, m.medicalBonusAmount) : "",
          m?.nominee ?? "", m?.remarks ?? ""];
      }),
      empty: "NIL: no women workers in this period",
    },
  }]);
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

const fyLabel = (fy?: number) => (fy ? `${fy}-${String((fy + 1) % 100).padStart(2, "0")} (1 April ${fy} to 31 March ${fy + 1})` : "");

export function bonusFormC(ctx: BuildCtx): DocModel {
  const lines = bonusLines(ctx);
  const t = (f: (l: BonusLine) => number) => r2(lines.reduce((s, l) => s + f(l), 0));
  return doc("bonus-form-c", ctx, [{
    ...head(ctx.forms, "bonus-form-c"), signature: true,
    meta: [["Name of the establishment", ctx.lh.name], ["Accounting year", fyLabel(ctx.fy)], ["Bonus declared", `${ctx.bonusPct ?? 8.33}% of salary or wage`],
      ["Bonus ceiling", "Higher of Rs 7,000 or the minimum wage, per worker per month"]],
    table: {
      columns: [{ label: "S.No", num: true, dp: 0 }, { label: "Name of the employee" }, { label: "Father's name" }, { label: "Completed 15 years of age at start of year" },
        { label: "Designation" }, { label: "Days worked in the year", num: true, dp: 1 }, { label: "Salary or wage for the year (bonus wages)", num: true },
        { label: "Bonus payable u/s 10 or 11", num: true, dp: 0 }, { label: "Puja / customary bonus paid", num: true }, { label: "Interim bonus / paid in advance", num: true },
        { label: "Income tax deducted", num: true }, { label: "Deduction for financial loss", num: true }, { label: "Total deducted", num: true },
        { label: "Net amount payable", num: true }, { label: "Amount actually paid" }, { label: "Date paid" }, { label: "Signature / thumb impression" }],
      rows: lines.map((l, i) => [i + 1, `${l.name} (${l.code})`, l.father, l.over15 ? "Yes" : "No", l.designation, l.daysWorked, l.bonusWages,
        l.payable, 0, l.advancePaid, 0, 0, l.advancePaid, l.net, "", "", l.eligible ? "" : "Not eligible"]),
      footer: ["", "Total", "", "", "", null, t((l) => l.bonusWages), t((l) => l.payable), 0, t((l) => l.advancePaid), 0, 0, t((l) => l.advancePaid), t((l) => l.net), "", "", ""],
    },
  }]);
}

export function bonusFormD(ctx: BuildCtx): DocModel {
  const lines = bonusLines(ctx);
  const benefited = lines.filter((l) => l.payable > 0);
  return doc("bonus-form-d", ctx, [{
    ...head(ctx.forms, "bonus-form-d"), signature: true,
    kv: [
      ["1. Name of the establishment and its complete postal address", `${ctx.lh.name}${ctx.lh.address ? `, ${ctx.lh.address}` : ""}`],
      ["2. Nature of the industry", "Contract labour / manpower services"],
      ["3. Name of the employer", ctx.lh.signatory || ctx.lh.name],
      ["4. Total number of employees", lines.length],
      ["5. Number of employees benefited by bonus payments", benefited.length],
    ],
    table: {
      columns: [{ label: "Accounting year" }, { label: "Date of payment" }, { label: "Total bonus payable u/s 10 or 11", num: true, dp: 0 }, { label: "Settlement, if any" },
        { label: "Percentage of bonus declared" }, { label: "Total bonus actually paid", num: true, dp: 0 }, { label: "Date on which payment made" },
        { label: "Whether bonus paid to all employees; if not, reasons" }, { label: "Remarks" }],
      rows: [[fyLabel(ctx.fy), "", r2(lines.reduce((s, l) => s + l.payable, 0)), "-", `${ctx.bonusPct ?? 8.33}%`, r2(lines.reduce((s, l) => s + l.advancePaid, 0)), "",
        lines.some((l) => !l.eligible) ? `No: ${lines.filter((l) => !l.eligible).length} not eligible (salary above limit or under 30 days)` : "Yes", "Fill in the payment date once paid"]],
    },
  }], { orientation: "portrait" });
}

// ---------------------------------------------------------------- LWF statement (Form D in Karnataka; per-state form number)
export function lwfFormD(ctx: BuildCtx): DocModel {
  const byState = [...groupBy(ctx.rows.filter((r) => r.pay.lwfEmployee > 0 || r.pay.lwfEmployer > 0), (r) => r.site.state).entries()];
  const sections: DocSection[] = byState.map(([state, rows]) => {
    const months = [...groupBy(rows, (r) => `${r.year}-${String(r.month).padStart(2, "0")}`).entries()].sort(([a], [b]) => a.localeCompare(b));
    return {
      newPage: true, ...head(ctx.forms, "lwf-form-d", state), signature: true,
      meta: [["Name and address of establishment", `${ctx.lh.name}${ctx.lh.address ? `, ${ctx.lh.address}` : ""}`], ["LWF registration no", ctx.lh.raw.lwfRegistration ?? ""],
        ["State", state], ["Year", ctx.year ?? ctx.label]],
      table: {
        columns: [{ label: "Month" }, { label: "Employees", num: true, dp: 0 }, { label: "Employees' contribution", num: true }, { label: "Employer's contribution", num: true }, { label: "Total", num: true }],
        rows: months.map(([k, rs]) => [monthLabel(Number(k.slice(0, 4)), Number(k.slice(5, 7))), rs.length, sum(rs, (r) => r.pay.lwfEmployee), sum(rs, (r) => r.pay.lwfEmployer), sum(rs, (r) => r.pay.lwfEmployee + r.pay.lwfEmployer)]),
        footer: ["Total", rows.length, sum(rows, (r) => r.pay.lwfEmployee), sum(rows, (r) => r.pay.lwfEmployer), sum(rows, (r) => r.pay.lwfEmployee + r.pay.lwfEmployer)],
      },
    };
  });
  // the annexure lists every worker
  const annex: DocSection = {
    newPage: true, title: "Annexure: contribution per employee",
    table: {
      columns: [{ label: "S.No", num: true, dp: 0 }, { label: "Employee" }, { label: "Site" }, { label: "State" }, { label: "Month" }, { label: "Employee", num: true }, { label: "Employer", num: true }],
      rows: ctx.rows.filter((r) => r.pay.lwfEmployee > 0 || r.pay.lwfEmployer > 0).map((r, i) => [i + 1, `${r.emp.name} (${r.emp.code})`, r.site.code, r.site.state, monthLabel(r.year, r.month, true), r.pay.lwfEmployee, r.pay.lwfEmployer]),
    },
  };
  return doc("lwf-form-d", ctx, sections.length ? [...sections, annex] : [{ ...head(ctx.forms, "lwf-form-d"), paragraphs: ["No LWF was deducted in this year."] }], { orientation: "portrait" });
}

export const PERIOD_BUILDERS: Record<string, (ctx: BuildCtx) => DocModel> = {
  "wage-register": wageRegister, "wage-slips": wageSlips, "muster-roll": musterRoll, "employment-register": employmentRegister,
  "deductions-register": deductionsRegister, "overtime-register": overtimeRegister, "statutory-dues": (c) => statutoryDues(c), "bank-sheet": bankSheet, "clm-pack": (c) => statutoryDues(c, true),
  "er-form-d": erFormD, "esi-form-11": esiForm11, "maternity-form-a": maternityFormA, "form-xxiv": formXxiv,
  "bonus-form-c": bonusFormC, "bonus-form-d": bonusFormD, "lwf-form-d": lwfFormD,
};
