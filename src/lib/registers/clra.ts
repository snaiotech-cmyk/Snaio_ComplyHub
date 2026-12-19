/**
 * Contract labour registers as the rules print them.
 * Tamil Nadu: Forms XXVI, XXVII and XXVIII (G.O. (D) No. 201, Gazette of 3 August 2011).
 * Other states: the layout of the Central Rules, 1971 (Forms XIII, XVI, XVII, XIX, XXIII, XXIV) under the state's own form number.
 */
import { daysInMonth } from "../attendance";
import { dmy, monthLabel } from "../format";
import { r2 } from "../payroll/round";
import { ageOn, bySiteMonth, groupBy, type BuildCtx } from "./builders";
import type { Cell, DocModel, DocSection } from "./model";
import { byCode, cols, leaveDays, ms, N0, N2, nil, official, siteAddress, upper } from "./official";
import type { RegRow } from "./types";

const D1 = { num: true, dp: 1 };
const sum = (rows: RegRow[], f: (r: RegRow) => number) => r2(rows.reduce((s, r) => s + (f(r) || 0), 0));
const rs = (n: number) => `Rs ${n.toLocaleString("en-IN")}`;
const days = (r: RegRow) => r.att?.worked ?? r.pay.paidDays;
const who = (r: RegRow) => `${r.emp.name} (${r.emp.code})`;
const sex = (r: RegRow) => r.emp.gender?.[0] ?? "";
const seq = (n: number) => Array.from({ length: n }, (_, i) => String(i + 1));
const monthStart = (r: RegRow) => `${r.year}-${String(r.month).padStart(2, "0")}-01`;
const ageSex = (r: RegRow) => [ageOn(r.emp.dob, monthStart(r)), sex(r)].filter((x) => x !== "").join(" / ");
const rate = (r: RegRow) => (r.pl.wageType === "Daily" ? `${rs(r.pl.dailyRate)} per day` : `${rs(r2(r.pl.basic + r.pl.da + r.pl.hra + r.pl.conveyance + r.pl.special))} per month`);
const perHour = (r: RegRow) => (r.pay.otHours > 0 ? r2(r.pay.otWages / r.pay.otHours) : null);
const otherPay = (r: RegRow) => r2(r.pay.hra + r.pay.conveyance + r.pay.special + r.pay.otherEarnings);
/** name and amount of each non-zero part, for "indicate nature" */
const nature = (parts: [string, number][]) => parts.filter(([, v]) => v > 0).map(([k, v]) => `${k} ${r2(v).toLocaleString("en-IN")}`).join(", ");
const otherDed = (r: RegRow): [string, number][] => [["PT", r.pay.pt], ["LWF", r.pay.lwfEmployee], ["TDS", r.pay.tds], ["Advance", r.pay.advanceDeduction], ["Other", r.pay.otherDeductions]];
const total = (parts: [string, number][]) => r2(parts.reduce((s, [, v]) => s + (v || 0), 0));
const allNature = (rows: RegRow[], f: (r: RegRow) => [string, number][]) => nature(f(rows[0]).map(([k], i) => [k, sum(rows, (r) => f(r)[i][1])]));

/** Tamil Nadu omitted the central forms in 2011 and prints its own. */
const tnForm = (formNo: string, n: string) => new RegExp(`\\b${n}\\b`).test(formNo);
const formLine = (formNo: string) => upper({ formNo }).replace("FORM ", "FORM No. ");
const rule = (ref: string) => (ref ? `[See ${ref.replace(/^Rule/, "rule")}]` : undefined);

/** The four lines every central contract labour register starts with. */
export function contractBoxes(ctx: BuildCtx, r: RegRow, period?: [string, string]): Cell[][] {
  const contractor = [ms(ctx.lh.name), ctx.lh.address].filter(Boolean).join(", ");
  return [
    ["Name and address of Contractor", contractor, "Name and address of Establishment in/under which contract is carried on", siteAddress(r.site, r.client)],
    ["Nature and location of work", [r.site.natureOfWork || r.client.natureOfWork || r.pl.designation, r.site.location || r.site.name].filter(Boolean).join(", "),
      "Name and address of Principal Employer", [ms(r.client.name), r.client.address].filter(Boolean).join(", ")],
    ...(period ? [[...period] as Cell[]] : []),
  ];
}

const sections = (ctx: BuildCtx, key: string, title: string, f: (rows: RegRow[]) => DocSection): DocModel => {
  const list = bySiteMonth(ctx.rows).map((rows) => f([...rows].sort(byCode)));
  return official(key, ctx, list.length ? list : [nil(ctx, key, title)]);
};

// ------------------------------------------------------------------ register of wages (TN Form XXVII, central Form XVII)
export const wageRegister = (ctx: BuildCtx): DocModel => sections(ctx, "wage-register", "Register of Wages", (rows) => {
  const r0 = rows[0], f = ctx.forms("wage-register", r0.site.state), m = monthLabel(r0.year, r0.month), pay = (g: (p: RegRow["pay"]) => number) => sum(rows, (r) => g(r.pay));
  const anyLeave = rows.some((r) => leaveDays(r) > 0);
  const otherPays = allNature(rows, (r) => [["HRA", r.pay.hra], ["Conveyance", r.pay.conveyance], ["Special allowance", r.pay.special], ["Other earnings", r.pay.otherEarnings]]);
  const dates = [...new Set(rows.map((r) => r.pay.paymentDate))];
  const paidOn = dates.length === 1 && dates[0] ? dmy(dates[0]) : "....................";
  const sign = (r: RegRow) => [r.pay.paymentRef, dmy(r.pay.paymentDate)].filter(Boolean).join(", ");
  if (tnForm(f.formNo, "XXVII")) {
    const deds = allNature(rows, otherDed);
    return {
      formNo: formLine(f.formNo), rule: "[See Rule 78(1)(a)]", title: "Register of Wages",
      boxes: [
        ["Name of the Establishment", `${ms(r0.client.name)}, ${siteAddress(r0.site, r0.client)}`, "Wage Period", `Month: ${m.split(" ")[0]}`],
        ["Name of the Employer/Contractor with address", [ms(ctx.lh.name), ctx.lh.address].filter(Boolean).join(", "), "Year", String(r0.year)],
      ],
      table: {
        columns: cols(["Serial Number", N0], "Name of the workman", "Sex", "Designation/Nature of Work", "Daily rated/piece rated/monthly rated", "Wage Period-Week/FN/Month",
          ["Total Number of days worked during the Week/FN/Month", D1], ["Units of work done/Number of days worked", D1], "Daily rate of wages/piece rate", ["Overtime rate", N2],
          ["Basic wages", N2], ["Dearness allowance", N2], ["Other allowances/cash payment, nature to be specified", N2], ["Overtime earned", N2], ["Leave wages including cash in lieu of kinds", N2], ["Gross wages", N2],
          ["Provident Fund", N2], ["E.S.I.", N2], ["Other deductions (Indicate nature)", N2], ["Fines (If any)", N2], ["Total Deductions", N2], ["Net wages", N2],
          "Signature with date or Thumb Impression/Cheque No. and Date in case of Payment through Bank/Advice of the Bank to be appended", ["Total unpaid amounts accumulated", N2]),
        groups: [{ label: "Wages Earned", from: 10, to: 14 }, { label: "Deductions", from: 16, to: 19 }], numbers: seq(24).map((n) => `(${n})`),
        rows: rows.map((r, i): Cell[] => [i + 1, who(r), sex(r), r.pl.designation, r.pl.wageType === "Daily" ? "Daily rated" : "Monthly rated", "Month", days(r), days(r), rate(r), perHour(r),
          r.pay.basic, r.pay.da, otherPay(r), r.pay.otWages, null, r.pay.gross, r.pay.epfEmployee, r.pay.esiEmployee, total(otherDed(r)), r.pay.fineDeduction, r.pay.totalDeductions, r.pay.netPay, sign(r), null]),
        footer: ["", "GRAND TOTAL", "", "", "", "", null, null, "", null, pay((p) => p.basic), pay((p) => p.da), sum(rows, otherPay), pay((p) => p.otWages), null, pay((p) => p.gross),
          pay((p) => p.epfEmployee), pay((p) => p.esiEmployee), sum(rows, (r) => total(otherDed(r))), pay((p) => p.fineDeduction), pay((p) => p.totalDeductions), pay((p) => p.netPay), "", null],
      },
      paragraphs: [
        otherPays ? `Column 13, nature of payment: ${otherPays}.` : "", deds ? `Column 19, nature of deduction: ${deds}.` : "", anyLeave ? "Column 15: wages for paid leave days are included in columns 11 to 13." : "",
        `Certified that the wages have been paid to all the workers employed for the month of ${m} on ${paidOn}`,
      ].filter(Boolean),
      signature: true, sign: { right: "Signature of Employer/Manager/Contractor/Authorised Person" },
    };
  }
  const deds = (r: RegRow): [string, number][] => [["PF", r.pay.epfEmployee], ["ESI", r.pay.esiEmployee], ...otherDed(r), ["Fine or damage", r.pay.fineDeduction]];
  const all = allNature(rows, deds);
  return {
    formNo: upper(f), rule: rule(f.ruleRef), title: "REGISTER OF WAGES", boxes: contractBoxes(ctx, r0, ["Wage period: Monthly", m]),
    table: {
      columns: cols(["Sl. No.", N0], "Name of workman", "Serial No. in the register of workman", "Designation/nature of work done", ["No. of days worked", D1], "Units of work done", "Daily rate of wages/piece rate",
        ["Basic wages", N2], ["Dearness Allowance", N2], ["Overtime", N2], ["Other cash payment (Nature of payment to be indicated)", N2], ["Total", N2], "Deductions, if any, (indicate nature)", ["Net amount paid", N2],
        "Sign./Thumb impression of workman", "Initials of contractor or his representative"),
      groups: [{ label: "Amount of wages earned", from: 7, to: 11 }], numbers: seq(16),
      rows: rows.map((r, i): Cell[] => [i + 1, r.emp.name, r.emp.code, r.pl.designation, days(r), "", rate(r), r.pay.basic, r.pay.da, r.pay.otWages, otherPay(r), r.pay.gross,
        r.pay.totalDeductions ? `${r2(r.pay.totalDeductions).toLocaleString("en-IN")} (${nature(deds(r))})` : "Nil", r.pay.netPay, sign(r), ""]),
      footer: ["", "Total", "", "", null, "", "", pay((p) => p.basic), pay((p) => p.da), pay((p) => p.otWages), sum(rows, otherPay), pay((p) => p.gross), pay((p) => p.totalDeductions).toLocaleString("en-IN"), pay((p) => p.netPay), "", ""],
    },
    paragraphs: [otherPays ? `Column 11, nature of payment: ${otherPays}.` : "", all ? `Column 13, nature of deduction: ${all}.` : ""].filter(Boolean), signature: true,
  };
});

// ------------------------------------------------------------------ wage slip (TN Form XXVIII, central Form XIX)
const SLIP_SIGN = { left: "Signature or Thumb impression of the workman" };
export function wageSlips(ctx: BuildCtx): DocModel {
  const list = ctx.rows.map((r): DocSection => {
    const f = ctx.forms("wage-slips", r.site.state), p = r.pay, last = `${r.year}-${String(r.month).padStart(2, "0")}-${String(daysInMonth(r.year, r.month)).padStart(2, "0")}`;
    const from = r.pl.doj > monthStart(r) ? r.pl.doj : monthStart(r), to = r.pl.doe && r.pl.doe < last ? r.pl.doe : last;
    const leave = leaveDays(r);
    const note = [`Days worked ${days(r)}, paid ${p.paidDays}${leave ? `, leave ${leave}` : ""}, loss of pay ${r.att?.lop ?? 0}`, `UAN ${r.emp.uan || "-"}`, `ESI No. ${r.emp.esiNo || "-"}`,
      r.emp.account ? `Bank ${r.emp.bankName} xxxx${r.emp.account.slice(-4)}` : "", p.componentBreakup ? `Components: ${p.componentBreakup}` : ""].filter(Boolean).join("   |   ");
    if (tnForm(f.formNo, "XXVIII")) {
      const fine: [string, number][] = [...otherDed(r), ["Fine or damage", p.fineDeduction]], kinds = nature(fine);
      const allow = nature([["Conveyance", p.conveyance], ["Special", p.special], ["Other", p.otherEarnings]]);
      return {
        compact: true, formNo: formLine(f.formNo), rule: "[See rule 78 (1) (b)]", title: "Wage Slip",
        boxes: [
          ["(1) Name and address of the establishment", [ms(ctx.lh.name), ctx.lh.address, `at ${ms(r.client.name)}, ${r.site.name}`].filter(Boolean).join(", "), "(2) Name of the Workman", who(r)],
          ["(3) Father's/Husband's name", r.emp.father, "(4) Designation", r.pl.designation],
          ["(5) Date of entry into service", dmy(r.pl.doj), "(6) Wage period", `From: ${dmy(from)} To: ${dmy(to)}`],
        ],
        table: {
          columns: cols(["(7) Wage earned", { share: 0.36 }], ["Rs", { num: true, share: 0.14 }], ["Deductions", { share: 0.36 }], ["Rs", { num: true, share: 0.14 }]),
          rows: [
            ["(a) Basic", p.basic, "(h) E.P.F.", p.epfEmployee], ["(b) D.A.", p.da, "(i) E.S.I.", p.esiEmployee], ["(c) H.R.A.", p.hra, `(j) Other deductions${kinds ? `: ${kinds}` : ""}`, total(fine)],
            [`(d) OT wages${p.otHours ? ` (${p.otHours} hours)` : ""}`, p.otWages, "", null], [`(e) Leave wages${leave ? " (included above)" : ""}`, 0, "", null],
            [`(f) Other allowances${allow ? `: ${allow}` : ""}`, r2(p.conveyance + p.special + p.otherEarnings), "Total deductions", p.totalDeductions],
          ],
          footer: ["(g) Gross wages", p.gross, "Net amount paid", p.netPay],
        },
        paragraphs: [note], signature: true, sign: { ...SLIP_SIGN, right: "Signature of the employer/Manager/ or any other Authorised Person" },
      };
    }
    const ded = nature([["PF", p.epfEmployee], ["ESI", p.esiEmployee], ...otherDed(r), ["Fine or damage", p.fineDeduction]]);
    const earn = nature([["Basic", p.basic], ["DA", p.da], ["HRA", p.hra], ["Conveyance", p.conveyance], ["Special", p.special], ["OT", p.otWages], ["Other", p.otherEarnings]]);
    return {
      compact: true, formNo: upper(f), rule: rule(f.ruleRef), title: "WAGE SLIP",
      boxes: [
        ["Name and address of Contractor", [ms(ctx.lh.name), ctx.lh.address].filter(Boolean).join(", "), "Name and Father's/Husband's name of the workman", [who(r), r.emp.father].filter(Boolean).join(", ")],
        ["Name and location of work", [r.site.natureOfWork || r.pl.designation, r.site.name, r.site.location].filter(Boolean).join(", "), "For the Week/Fortnight/Month ending", dmy(last)],
      ],
      kv: [
        ["1. No. of days worked", days(r)], ["2. No. of units worked in case of piece rate workers", "Not applicable"], ["3. Rate of daily wages/piece rate", rate(r)],
        ["4. Amount of overtime wages", `${r2(p.otWages).toLocaleString("en-IN")}${p.otHours ? ` (${p.otHours} hours)` : ""}`], ["5. Gross wages payable", `${r2(p.gross).toLocaleString("en-IN")}${earn ? ` (${earn})` : ""}`],
        ["6. Deductions, if any", `${r2(p.totalDeductions).toLocaleString("en-IN")}${ded ? ` (${ded})` : ""}`], ["7. Net amount of wages paid", r2(p.netPay).toLocaleString("en-IN", { minimumFractionDigits: 2 })],
      ],
      paragraphs: [note], signature: true, sign: { ...SLIP_SIGN, right: "Initials of the Contractor or his representative" },
    };
  });
  const doc = official("wage-slips", ctx, list.length ? list : [nil(ctx, "wage-slips", "Wage Slip")]);
  return { ...doc, orientation: "portrait", sections: doc.sections.map((s) => ({ ...s, newPage: false })) };
}

// ------------------------------------------------------------------ muster roll (Form XVI)
export const musterRoll = (ctx: BuildCtx): DocModel => sections(ctx, "muster-roll", "Muster Roll", (rows) => {
  const r0 = rows[0], f = ctx.forms("muster-roll", r0.site.state), n = daysInMonth(r0.year, r0.month);
  return {
    formNo: upper(f), rule: rule(f.ruleRef), title: "MUSTER ROLL", boxes: contractBoxes(ctx, r0, ["For the month of", monthLabel(r0.year, r0.month)]),
    table: {
      columns: cols(["Sl. No.", N0], "Name of workman", "Father's/Husband's name", "Sex", ...seq(n), "Remarks"), groups: [{ label: "Dates", from: 4, to: 3 + n }],
      rows: rows.map((r, i): Cell[] => [i + 1, who(r), r.emp.father, sex(r), ...Array.from({ length: n }, (_, d) => r.muster[d] ?? ""),
        [r.att ? `Worked ${r.att.worked}` : "", `Paid ${r.pay.paidDays}`, r.att?.remarks ?? ""].filter(Boolean).join(", ")]),
    },
    paragraphs: ["P present, HD half day, WO weekly off, PH paid holiday, CL/SL/EL leave, L paid leave, ML maternity leave, A absent or loss of pay, - not employed."], signature: true,
  };
});

// ------------------------------------------------------------------ register of employment (TN Form XXVI per month, central Form XIII)
const HOURS: Record<string, number> = { P: 8, HD: 4 };
export function employmentRegister(ctx: BuildCtx): DocModel {
  const tn = (r: RegRow) => tnForm(ctx.forms("employment-register", r.site.state).formNo, "XXVI");
  const otOf = (r: RegRow) => new Map((ctx.otDays ?? []).filter((x) => x.empCode === r.emp.code && x.siteCode === r.site.code && x.day.startsWith(monthStart(r).slice(0, 7))).map((x) => [Number(x.day.slice(8)), x.hours]));
  const monthly = bySiteMonth(ctx.rows.filter(tn)).map((block): DocSection => {
    const rows = [...block].sort(byCode), r0 = rows[0], f = ctx.forms("employment-register", r0.site.state), n = daysInMonth(r0.year, r0.month);
    return {
      formNo: formLine(f.formNo), rule: "(See Rule 75)", title: "Register of Employment of Contract Labour",
      boxes: [
        ["Name and address of the Principal Employer", [ms(r0.client.name), r0.client.address].filter(Boolean).join(", "), "Month", monthLabel(r0.year, r0.month).split(" ")[0]],
        ["Name and address of the Contractor", [ms(ctx.lh.name), ctx.lh.address].filter(Boolean).join(", "), "Year", String(r0.year)],
        ["Name and location of the work site", siteAddress(r0.site, r0.client)],
      ],
      table: {
        columns: cols(["Serial Number", N0], "Name of the workman", "Age and Sex", "Permanent Home address", "Local address", "Designation (Nature of work)", "Father's/Husband's name", "Date of Entry into Service", "Rates of Wages",
          ...seq(n), ["Number of days worked", D1], "Signature or Thumb impression of the workman", "Date of termination of employment", "Signature of Contractor / Representative"),
        groups: [{ label: "Daily hours of work done", from: 9, to: 8 + n }],
        numbers: [...seq(9).map((x) => `(${x})`), "(10)", ...Array(n - 1).fill(""), "(11)", "(12)", "(13)", "(14)"],
        rows: rows.map((r, i): Cell[] => {
          const ot = otOf(r);
          return [i + 1, who(r), ageSex(r), r.emp.permanentAddress, r.emp.localAddress, r.pl.designation, r.emp.father, dmy(r.pl.doj), rate(r),
            ...Array.from({ length: n }, (_, d): Cell => { const c = r.muster[d] ?? "", h = (HOURS[c] ?? 0) + (ot.get(d + 1) ?? 0); return h ? String(r2(h)) : c; }),
            r.att?.worked ?? null, "", dmy(r.pl.doe), ""];
        }),
      },
      paragraphs: ["Hours: 8 for a full day and 4 for a half day, plus overtime marked for that day. WO weekly off, PH paid holiday, CL/SL/EL/L paid leave, ML maternity leave, A absent or loss of pay, - not employed."], signature: true,
    };
  });
  const perSite = [...groupBy(ctx.rows.filter((r) => !tn(r)), (r) => r.site.code).values()].map((rows): DocSection => {
    // one line per worker, as in the latest month
    const list = [...new Map([...rows].sort((a, b) => a.year * 100 + a.month - (b.year * 100 + b.month)).map((r) => [r.emp.code, r])).values()].sort(byCode);
    const f = ctx.forms("employment-register", rows[0].site.state);
    return {
      formNo: upper(f), rule: rule(f.ruleRef), title: "REGISTER OF WORKMEN EMPLOYED BY CONTRACTOR", boxes: contractBoxes(ctx, rows[0]),
      table: {
        columns: cols(["Sl. No.", N0], "Name and surname of workman", "Age and Sex", "Father's/Husband's name", "Nature of Employment/Designation", "Permanent House address of workman (Village & Tehsil/Taluk and Distt.)", "Local address",
          "Date of commencement of employment", "Signature or Thumb impression of workman", "Date of termination of employment", "Reasons for termination", "Remarks"),
        numbers: seq(12),
        rows: list.map((r, i): Cell[] => [i + 1, who(r), ageSex(r), r.emp.father, r.pl.designation, r.emp.permanentAddress, r.emp.localAddress, dmy(r.pl.doj), "", dmy(r.pl.doe),
          r.pl.doe ? ctx.exitReasons?.[`${r.emp.code}|${r.site.code}`] ?? "" : "", [r.emp.uan ? `UAN ${r.emp.uan}` : "", r.emp.esiNo ? `ESI ${r.emp.esiNo}` : ""].filter(Boolean).join(", ")]),
      },
      signature: true,
    };
  });
  const all = [...monthly, ...perSite];
  const doc = official("employment-register", ctx, all.length ? all : [nil(ctx, "employment-register", "Register of Employment")]);
  // 44 columns: printed on A3 (it also prints on A4 with "fit to page")
  return monthly.length ? { ...doc, paper: "A3" } : doc;
}

// ------------------------------------------------------------------ register of overtime (Form XXIII)
export const overtimeRegister = (ctx: BuildCtx): DocModel => sections(ctx, "overtime-register", "Register of Overtime", (rows) => {
  const r0 = rows[0], f = ctx.forms("overtime-register", r0.site.state), m = monthLabel(r0.year, r0.month), ot = rows.filter((r) => r.pay.otHours > 0);
  const dates = (r: RegRow) => (ctx.otDays ?? []).filter((x) => x.empCode === r.emp.code && x.siteCode === r.site.code && x.day.startsWith(monthStart(r).slice(0, 7))).map((x) => `${Number(x.day.slice(8))} (${x.hours} h)`).join(", ");
  return {
    formNo: upper(f), rule: rule(f.ruleRef), title: "REGISTER OF OVERTIME", boxes: contractBoxes(ctx, r0, ["Month", m]),
    table: {
      columns: cols(["Sl. No.", N0], "Name of the workman", "Father's/husband's name", "Sex", "Designation/nature of employment", "Dates on which overtime worked", ["Total overtime worked or production in case of piece-rated (hours)", D1],
        ["Normal rates of wages (per hour)", N2], ["Overtime rate of wages (per hour)", N2], ["Overtime earning", N2], "Date on which overtime wages paid", "Remarks"),
      numbers: seq(12), empty: `No overtime worked in the month of ${m}`,
      rows: ot.map((r, i): Cell[] => [i + 1, who(r), r.emp.father, sex(r), r.pl.designation, dates(r), r.pay.otHours, r2(r.pay.otWages / r.pay.otHours / 2), perHour(r), r.pay.otWages, dmy(r.pay.paymentDate), ""]),
      footer: ot.length ? ["", "Total", "", "", "", "", sum(ot, (r) => r.pay.otHours), null, null, sum(ot, (r) => r.pay.otWages), "", ""] : undefined,
    },
    signature: true,
  };
});

// ------------------------------------------------------------------ half-yearly return (Form XXIV)
export function formXxiv(ctx: BuildCtx): DocModel {
  const h = ctx.half, ending = h ? (h.half === 1 ? `30-Jun-${h.year}` : `31-Dec-${h.year}`) : ctx.label;
  const is = (r: RegRow, g: string) => (r.emp.gender || "").startsWith(g);
  const list = [...groupBy(ctx.rows, (r) => r.site.code).values()].flatMap((rows): DocSection[] => {
    const r0 = rows[0], f = ctx.forms("form-xxiv", r0.site.state);
    const months = [...groupBy(rows, (r) => `${r.year}-${String(r.month).padStart(2, "0")}`).entries()].sort(([a], [b]) => a.localeCompare(b)).map(([, v]) => v);
    const heads = (v: RegRow[]) => new Set(v.map((r) => r.emp.code)).size;
    const peak = months.reduce((a, b) => (heads(b) > heads(a) ? b : a), months[0]);
    const split = (v: RegRow[], g: (x: RegRow[]) => number, money = false) => {
      const t = (n: number) => (money ? rs(n) : n.toLocaleString("en-IN"));
      return `Men: ${t(g(v.filter((r) => is(r, "M"))))}   Women: ${t(g(v.filter((r) => is(r, "F"))))}   Children: ${money ? "Nil" : 0}   Total: ${t(g(v))}`;
    };
    const worked = (v: RegRow[]) => sum(v, (r) => r.att?.worked ?? 0);
    const offPaid = rows.some((r) => r.att && r.att.weeklyOffs > 0 && r.pay.paidDays > r.att.worked + r.att.holidays + leaveDays(r));
    return [{
      formNo: upper(f), rule: rule(f.ruleRef), title: "RETURN TO BE SENT BY THE CONTRACTOR TO THE LICENSING OFFICER", boxes: [["Half year ending", ending]],
      kv: [
        ["1. Name and address of Contractor", [ctx.lh.name, ctx.lh.address].filter(Boolean).join(", ")],
        ["2. Name and address of Establishment", siteAddress(r0.site, r0.client)],
        ["3. Name and address of Principal Employer", [r0.client.name, r0.client.address].filter(Boolean).join(", ")],
        ["4. Duration of contract", `From ${dmy(r0.client.contractStart) || "........"} to ${dmy(r0.client.contractEnd) || "........"}`],
        ["5. No. of days during the half year on which: (a) the establishment of the principal employer had worked", ""],
        ["(b) the contractor's establishment had worked", sumNum(months.map((v) => Math.max(0, ...v.map((r) => r.att?.worked ?? 0))))],
        ["6. Maximum number of contract labour employed on any day during the half year", split(peak, heads)],
        ["7. (i) Daily hours of work and spread over", "8 hours a day"],
        ["(ii) (a) Whether weekly holidays observed and on what day", `Yes, ${r0.site.weeklyOffDay}`],
        ["(b) If so, whether it was paid for", offPaid ? "Yes" : ""],
        ["(iii) Number of man hours of overtime worked", sum(rows, (r) => r.pay.otHours).toLocaleString("en-IN")],
        ["8. Number of mandays worked by", split(rows, worked)],
        ["9. Amount of wages paid", split(rows, (v) => sum(v, (r) => r.pay.gross), true)],
        ["10. Amount of deductions from wages, if any", split(rows, (v) => sum(v, (r) => r.pay.totalDeductions), true)],
        ["11. Whether the following have been provided: (i) Canteen", ""], ["(ii) Rest Rooms", ""], ["(iii) Drinking water", ""], ["(iv) Creches", ""], ["(v) First Aid", ""],
      ],
      paragraphs: ["(If the answer is 'yes' state briefly standards provided)"], signature: true, sign: { right: "Signature of Contractor" },
    }];
  });
  const doc = official("form-xxiv", { ...ctx, label: h ? (h.half === 1 ? `January to June ${h.year}` : `July to December ${h.year}`) : ctx.label }, list.length ? list : [{ ...nil(ctx, "form-xxiv", "Half-yearly return"), paragraphs: ["No payroll in this half-year."] }]);
  return { ...doc, orientation: "portrait" };
}
const sumNum = (v: number[]) => r2(v.reduce((a, b) => a + b, 0));
