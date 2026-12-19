/**
 * Registers and certificates laid out exactly as the compliance expert's formats (December 2026): the same boxes,
 * headings, grouped columns and column numbers. One page per site and month, with the client and the contractor named.
 */
import { getDocDef } from "../docs";
import { dmy, monthLabel } from "../format";
import { r0, r2 } from "../payroll/round";
import { ageOn, bonusLines, bySiteMonth, groupBy, type BonusLine, type BuildCtx } from "./builders";
import { safeFile, type Cell, type DocColumn, type DocModel, type DocSection } from "./model";
import type { PersonCtx } from "./person";
import type { FormResolver, RegClient, RegRow, RegSite } from "./types";

export const cols = (...labels: (string | [string, Partial<DocColumn>])[]): DocColumn[] => labels.map((l) => (typeof l === "string" ? { label: l } : { label: l[0], ...l[1] }));
export const N0 = { num: true, dp: 0 };
export const N2 = { num: true };
export const ms = (n: string) => (n ? (/^m\/s/i.test(n) ? n : `M/s ${n}`) : "");
export const both = (client: string, contractor: string) => [ms(client), ms(contractor)].filter(Boolean).join(", ");
const female = (r: RegRow) => /^f/i.test(r.emp.gender), male = (r: RegRow) => /^m/i.test(r.emp.gender);
const paid = (d: string, a: number) => [dmy(d), a ? `Rs ${a.toLocaleString("en-IN")}` : ""].filter(Boolean).join(", ");
export const upper = (f: { formNo: string }) => f.formNo.replace(/^forms?\s*(no\.?)?\s*/i, "FORM ");
export const siteAddress = (s: RegSite, c: RegClient) => [s.name, s.address || c.address, s.location, s.state].filter((x, i, a) => x && a.indexOf(x) === i).join(", ");
export const byCode = (a: RegRow, b: RegRow) => a.emp.code.localeCompare(b.emp.code, "en", { numeric: true });
export const leaveDays = (r: RegRow) => (r.att ? r.att.cl + r.att.sl + r.att.el || r.att.paidLeave : 0);

export const official = (key: string, ctx: BuildCtx, sections: DocSection[]): DocModel => ({
  key, title: getDocDef(key)?.name ?? key, orientation: "landscape", official: true, letterhead: ctx.lh, fileName: safeFile(`${key}-${ctx.label}`),
  sections: sections.map((s) => ({ ...s, newPage: sections.length > 1 })),
});
export const nil = (ctx: BuildCtx, key: string, title: string): DocSection => ({ formNo: upper(ctx.forms(key)), title, paragraphs: [`No workers in this selection (${ctx.label}).`] });

// ------------------------------------------------------------------ Form XXIX: advances, damage or loss, fines
const XXIX = "REGISTER OF ADVANCES, DEDUCTIONS FOR DAMAGE OR LOSS AND FINES";
export function advancesRegister(ctx: BuildCtx): DocModel {
  const sections = bySiteMonth(ctx.rows).map((rows): DocSection => {
    const { site, client, year, month } = rows[0], f = ctx.forms("deductions-register", site.state), m = monthLabel(year, month);
    const lines = (ctx.advanceLines ?? []).filter((x) => x.siteCode === site.code && x.year === year && x.month === month);
    const body = [...rows].sort(byCode).flatMap((r, n): Cell[][] => {
      const of = (g: "Advance" | "Damage" | "Fine") => lines.filter((x) => x.empCode === r.emp.code && x.group === g);
      const adv = of("Advance"), dam = of("Damage"), fin = of("Fine");
      const remark = [
        r.pay.advanceDeduction ? `Advance recovered this month Rs ${r.pay.advanceDeduction}` : "", r.pay.fineDeduction ? `Fine or damage recovered this month Rs ${r.pay.fineDeduction}` : "",
        r.pay.otherDeductions ? `Other deductions Rs ${r.pay.otherDeductions}` : "",
      ].filter(Boolean).join("; ");
      return Array.from({ length: Math.max(1, adv.length, dam.length, fin.length) }, (_, i): Cell[] => {
        const a = adv[i], d = dam[i], x = fin[i], who: Cell[] = i ? ["", "", "", "", ""] : [n + 1, r.emp.code, r.emp.name, r.emp.father, r.pl.designation];
        return [...who, dmy(a?.date), a?.total, a?.installments, dmy(a?.completedOn), d?.reason, d?.showCause, d?.total, d?.installments, dmy(d?.completedOn),
          x?.reason, x?.showCause, x?.total, dmy(x?.completedOn), "", i ? "" : remark];
      });
    });
    const none = (g: string) => !lines.some((x) => x.group === g);
    const notes = [
      none("Advance") && !rows.some((r) => r.pay.advanceDeduction) ? `Advance amount not paid for the month of ${m}` : "",
      none("Damage") && !rows.some((r) => r.pay.fineDeduction && none("Fine")) ? `No deduction for damage or loss for the month of ${m}` : "",
      none("Fine") && !rows.some((r) => r.pay.fineDeduction && none("Damage")) ? `No fines for the month of ${m}` : "",
    ].filter(Boolean).map((x, i) => `Note ${i + 1}. ${x}`);
    return {
      formNo: upper(f).replace("FORM ", "FORM No. "), rule: `[See ${/XXIX/.test(f.formNo) ? "Rule 78 (1) (d)" : f.ruleRef}]`, title: XXIX,
      boxes: [["Name and address of the Establishment", `${both(client.name, ctx.lh.name)}, ${siteAddress(site, client)}`, "MONTH / YEAR", m.toUpperCase()]],
      table: {
        columns: cols(["Sl. No", N0], "Employee ID", "Name of the workman", "Father's/Husband's name", "Designation",
          "Date of payment", ["Amount Paid", N2], ["No. of installments to be recovered", N0], "Date on which recovery completed",
          "Damage/Loss caused", "Date of Show Cause Notice", ["Total amount of deduction imposed", N2], ["No. of installments to be recovered", N0], "Date on which deduction completed",
          "Act or omission", "Date of Show Cause Notice", ["Amount of fine imposed", N2], "Date on which fine recovery completed",
          "Signature or Thumb Impression of the workman", "Remarks"),
        groups: [{ label: "Advance paid", from: 5, to: 8 }, { label: "Deductions for Damage/Loss", from: 9, to: 13 }, { label: "Fines", from: 14, to: 17 }],
        rows: body,
      },
      paragraphs: notes.length ? notes : undefined, signature: true,
    };
  });
  return official("deductions-register", ctx, sections.length ? sections : [nil(ctx, "deductions-register", XXIX)]);
}

// ------------------------------------------------------------------ Form 11: accident book
export function accidentBook(ctx: BuildCtx): DocModel {
  const columns = cols("Sl. No", "Date of Notice", "Time of Notice", "Name and address of injured person", "Sex", "Age", "Insurance No.", "Shift, department and occupation of the employee",
    "Cause", "Nature", "Date", "Time", "Place", "What exactly was the injured person doing at the time of accident",
    "Name, Occupation, address and signature or the thumb impression of the person(s) giving notice", "Signature and designation of the person who makes the entry in the Accident Book",
    "Name, address and occupation of two witnesses", "Remarks, if any");
  const all = ctx.accidents ?? [], used = new Set<number>();
  const page = (site: RegSite | null, client: RegClient | null, when: string, list: typeof all): DocSection => ({
    formNo: upper(ctx.forms("esi-form-11", site?.state)),
    boxes: [
      ["Name of the Establishment", both(client?.name ?? "", ctx.lh.name), "Month", when],
      ["Address of the Establishment", site && client ? siteAddress(site, client) : ctx.lh.address, "ESI code", ctx.lh.raw.esiCode ?? ""],
    ],
    table: {
      columns, groups: [{ label: "Details of Injury", from: 8, to: 12 }], numbers: columns.map((_, i) => String(i + 1)), empty: `No Accident Month of ${when}`,
      rows: list.map((a, i): Cell[] => [String(i + 1), dmy(a.noticeDate || a.date), a.noticeTime || a.time, [`${a.empName} (${a.empCode})`, a.address].filter(Boolean).join(", "), a.gender?.[0] ?? "", ageOn(a.dob, a.date), a.esiNo,
        [a.shiftDepartment, a.designation].filter(Boolean).join(", "), a.cause, a.injury, dmy(a.date), a.time, a.place, a.activity, a.noticeBy ?? "", a.enteredBy ?? "", a.witnesses,
        [a.reportedOn ? `Reported to ESIC on ${dmy(a.reportedOn)}` : "", a.remarks].filter(Boolean).join("; ")]),
    },
    signature: true,
  });
  const sections = bySiteMonth(ctx.rows).map((rows) => {
    const { site, client, year, month } = rows[0], ym = `${year}-${String(month).padStart(2, "0")}`;
    const mine = all.filter((a, i) => { const ok = a.siteCode === site.code && a.date.startsWith(ym); if (ok) used.add(i); return ok; });
    return page(site, client, monthLabel(year, month), mine);
  });
  // an accident at a site whose month has no payroll is never left out
  const rest = all.filter((_, i) => !used.has(i));
  if (rest.length || !sections.length) sections.push(page(null, null, ctx.label, rest));
  return official("esi-form-11", ctx, sections);
}

// ------------------------------------------------------------------ Form A: maternity muster roll
const FORM_A = "MATERNITY BENEFIT - MUSTER ROLL REGISTER";
export function maternityMuster(ctx: BuildCtx): DocModel {
  const D1 = { num: true, dp: 1 };
  const columns = cols(["S.No", N0], "Employee ID", "Name of the Workman", "Father's/Husband's Name", "Date of Appointment", "Nature of Work",
    "Month", ["No. of days employed", D1], ["No. of days laid off", D1], ["No. of days not employed", D1], "Remark",
    "Date on which the woman gives notice under Section 6", "Date of discharge / dismissal, if any", "Date of production of proof of pregnancy under Section 6", "Date of birth of child",
    "Date of production of proof of delivery / miscarriage [Medical Termination of pregnancy / tubectomy operation / death]", "Date of production of proof of illness referred to in Section 10",
    "Date with the amount of maternity benefit paid in advance of expected delivery", "Date with the amount of subsequent payment of maternity benefit", "Date with the amount of bonus, if paid, under Section 8",
    "Date with the amount of wages paid on account of leave under Section 9", "Date with the amount of wages paid on account of leave under Section 10 and period of leave granted",
    "Name of the person nominated by the woman under Section 6", "If the woman dies, the date of her death, the name of the person to whom maternity benefit and / or other amount was paid, the amount thereof, and the date of payment",
    "If the woman dies and the child survives, the name of the person to whom the amount of maternity benefit was paid on behalf of the child and the period for which it was paid", "Signature of the employer authenticating the entries in the muster roll", "Remarks column for the use of the Inspector");
  const numbers = ["(1)", "1(b)", "(2)", "(3)", "(4)", "(5)", "(a)", "(b)", "(c)", "(d)", "(e)", ...Array.from({ length: 16 }, (_, i) => `(${i + 6})`)];
  const mats = ctx.maternity ?? [];
  const sections = bySiteMonth(ctx.rows).map((rows): DocSection => {
    const { site, client, year, month } = rows[0], f = ctx.forms("maternity-form-a", site.state);
    const women = rows.filter(female).length, unknown = rows.filter((r) => !female(r) && !male(r)).length;
    const note = women ? "" : unknown ? `Note: no women workers are entered; the gender is missing for ${unknown} ${unknown === 1 ? "worker" : "workers"} in the employee master.` : "Note: Not Applicable (All are Male Employees)";
    return {
      formNo: `Form No ${f.formNo.replace(/^form\s*/i, "")} [See Rule 3]`, title: FORM_A,
      boxes: [["Name and address of the Establishment", `${both(client.name, ctx.lh.name)}, ${siteAddress(site, client)}`, "Month / Year", monthLabel(year, month)]],
      table: {
        columns, numbers, groups: [{ label: "Dates with month and year in which she is employed, laid off and not employed", from: 6, to: 10 }],
        rows: [...rows].sort(byCode).map((r, i): Cell[] => {
          const start: Cell[] = [i + 1, r.emp.code, r.emp.name];
          if (!female(r)) return [...start, ...Array(columns.length - 3).fill("")];
          const x = mats.find((m) => m.empCode === r.emp.code && m.siteCode === site.code), birth = x?.eventType === "Delivery";
          return [...start, r.emp.father, dmy(r.pl.doj), r.pl.designation,
            monthLabel(year, month, true), r.att ? r2(r.att.worked + r.att.weeklyOffs + r.att.holidays) : r.pay.paidDays, 0, r.att ? r2(r.att.lop + (r.att.maternity ?? 0) + leaveDays(r)) : "", x ? `Leave ${dmy(x.leaveFrom)} to ${dmy(x.leaveTo)}` : "",
            dmy(x?.noticeDate), dmy(x?.dischargeDate || r.pl.doe), dmy(x?.proofOfPregnancyDate), birth ? dmy(x?.eventDate) : "",
            x ? [birth ? "" : `${x.eventType} ${dmy(x.eventDate)}`.trim(), dmy(x.proofOfEventDate)].filter(Boolean).join(", ") : "", dmy(x?.illnessProofDate),
            x ? paid(x.advancePaidOn, x.advanceAmount) : "", x ? paid(x.balancePaidOn, x.balanceAmount) : "", x ? paid(x.medicalBonusPaidOn, x.medicalBonusAmount) : "",
            x ? paid(x.leave9PaidOn ?? "", x.leave9Amount ?? 0) : "", x ? [paid(x.leave10PaidOn ?? "", x.leave10Amount ?? 0), x.leave10Period].filter(Boolean).join(", ") : "",
            x?.nominee ?? "", x?.deathDetails ?? "", x?.childPayee ?? "", "", x?.remarks ?? ""];
        }),
      },
      paragraphs: note ? [note] : undefined, signature: true,
    };
  });
  return official("maternity-form-a", ctx, sections.length ? sections : [nil(ctx, "maternity-form-a", FORM_A)]);
}

// ------------------------------------------------------------------ Form D: equal remuneration
const SKILL_ORDER = ["Highly Skilled", "Skilled", "Semi-Skilled", "Unskilled"];
export function equalRemuneration(ctx: BuildCtx): DocModel {
  const range = (v: number[]) => { const lo = r0(Math.min(...v)), hi = r0(Math.max(...v)); return lo === hi ? String(lo) : `${lo} to ${hi}`; };
  const sections = [...groupBy(ctx.rows, (r) => r.site.code).values()].map((rows): DocSection => {
    // every worker once, as in the latest month
    const list = [...new Map([...rows].sort((a, b) => a.year * 100 + a.month - (b.year * 100 + b.month)).map((r) => [r.emp.code, r])).values()];
    const { site, client } = rows[0], f = ctx.forms("er-form-d", site.state), women = list.filter(female).length;
    const daily = (r: RegRow) => r.pl.wageType === "Daily";
    const basic = (r: RegRow) => (daily(r) ? r.pl.dailyRate * 26 : r.pl.basic), other = (r: RegRow) => r.pl.conveyance + r.pl.special;
    const groups = [...groupBy(list, (r) => r.pl.skill || "Unskilled").entries()].sort(([a], [b]) => SKILL_ORDER.indexOf(a) - SKILL_ORDER.indexOf(b));
    return {
      formNo: upper(f), rule: "(See Rule 6 of the Equal Remuneration Rules, 1976)", title: "Register to be maintained by the Employer Under Rule 6 of the Equal Remuneration Rules, 1976",
      boxes: [
        ["Name of the establishment with full address", `${both(client.name, ctx.lh.name)}, ${siteAddress(site, client)}`, "Total Number of Men workers employed", list.length - women],
        ["Total Number of workers employed", list.length, "Total Number of Women workers employed", women],
      ],
      table: {
        columns: cols("Category of Workers", "Brief description of work", ["No. of Men employed", N0], ["No. of women employed", N0], "Rate of remuneration paid",
          "Basic wage or Salary", "Dearness Allowance", "House Rent Allowance", "Other Allowances", "Cash value of concessional supply of essential commodities"),
        groups: [{ label: "Components of remuneration", from: 5, to: 9 }],
        rows: groups.map(([skill, rs]): Cell[] => [skill.toUpperCase(), [...new Set(rs.map((r) => r.pl.designation))].join(" / "), rs.filter((r) => !female(r)).length, rs.filter(female).length,
          range(rs.map((r) => (daily(r) ? basic(r) : basic(r) + r.pl.da + r.pl.hra + other(r)))), range(rs.map(basic)), range(rs.map((r) => r.pl.da)), range(rs.map((r) => r.pl.hra)), range(rs.map(other)), "0"]),
      },
      signature: true,
    };
  });
  return official("er-form-d", ctx, sections.length ? sections : [nil(ctx, "er-form-d", "Register of equal remuneration")]);
}

// ------------------------------------------------------------------ Form C: bonus paid (for the year, and for a month's bonus)
interface CLine { code: string; name: string; father: string; over15: boolean; designation: string; days: number; wages: number; payable: number; interim: number; net: number; paid: number | ""; note: string }
function bonusPage(o: { title: string; month: boolean; establishment: string; workingDays: number; pct: number; lines: CLine[] }): DocSection {
  const t = (f: (l: CLine) => number) => r2(o.lines.reduce((s, l) => s + f(l), 0));
  const unit = o.month ? "Month" : "year", D1 = { num: true, dp: 1 };
  return {
    formNo: "FORM NO: C", rule: "[See Rule 4 (C) of the Payment of Bonus Rules, 1975]", title: o.title,
    boxes: [["Name of the Establishment", o.establishment, `No. of working days in the ${unit.toLowerCase()}`, o.workingDays], ["Bonus declared", `${o.pct}%`, "Employees", o.lines.length]],
    table: {
      columns: cols(["Sl. No", N0], "EMP ID", "Name of the Employee and Father's Name", "Whether he has completed 15 yrs of age at the beginning of the account year", "Designation", [`No. of days worked in the ${unit}`, D1],
        [`Total salary or wage in respect of the accounting ${unit.toLowerCase()}`, N2], ["Amount of bonus payable under Sec. 10 or Sec 11 as the case may be", N2],
        ["Puja bonus or other customary bonus paid during the accounting year", N2], ["Interim bonus or bonus paid in advance", N2], ["Amount of income-tax deducted", N2],
        ["Deduction on account of financial loss, if any, caused by misconduct of the employee", N2], ["Total sum deducted under Cols. 9, 10, 10A and 11", N2],
        ["Net Amount Payable (Col. 8 minus Col. 12)", N2], ["Amount actually paid", N2], "Date on which paid and Signature/thumb impression of the employee"),
      groups: [{ label: "DEDUCTIONS", from: 8, to: 12 }], numbers: ["1", "1(a)", "2 & 3", "4", "5", "6", "7", "8", "9", "10", "10 - A", "11", "12", "13", "14", "15 & 16"],
      rows: o.lines.map((l, i): Cell[] => [i + 1, l.code, [l.name, l.father].filter(Boolean).join(", "), l.over15 ? "Yes" : "No", l.designation, l.days, l.wages, l.payable, 0, l.interim, 0, 0, l.interim, l.net, l.paid, l.note]),
      footer: ["", "", "Total", "", "", null, t((l) => l.wages), t((l) => l.payable), 0, t((l) => l.interim), 0, 0, t((l) => l.interim), t((l) => l.net), t((l) => Number(l.paid) || 0), ""],
    },
    signature: true,
  };
}
const bonusDays = (r: RegRow) => (r.att ? r2(r.att.worked + r.att.holidays + leaveDays(r)) : r.pay.paidDays);
const maxDays = (rows: RegRow[]) => Math.max(0, ...rows.map(bonusDays));

export function bonusYear(ctx: BuildCtx): DocModel {
  const fy = ctx.fy ?? new Date().getFullYear();
  const workingDays = [...groupBy(ctx.rows, (r) => `${r.year}-${r.month}`).values()].reduce((s, rs) => s + maxDays(rs), 0);
  const lines = bonusLines(ctx).map((l: BonusLine): CLine => ({
    code: l.code, name: l.name, father: l.father, over15: l.over15, designation: l.designation, days: l.daysWorked, wages: l.bonusWages, payable: l.payable, interim: l.advancePaid, net: l.net, paid: "", note: l.eligible ? "" : "Not eligible",
  }));
  return official("bonus-form-c", ctx, [bonusPage({
    title: `Bonus Paid to Employees for the accounting year ending on the 31-Mar-${fy + 1}`, month: false, establishment: [ms(ctx.lh.name), ctx.lh.address].filter(Boolean).join(", "), workingDays, pct: ctx.bonusPct ?? 8.33, lines,
  })]);
}

/** Bonus paid with the month's salary (company profile: bonus paid every month). */
export function bonusMonth(ctx: BuildCtx): DocModel {
  const pct = ctx.bonusPct ?? 8.33;
  const sections = bySiteMonth(ctx.rows).map((rows) => {
    const { site, client, year, month } = rows[0], fyStart = `${month >= 4 ? year : year - 1}-04-01`;
    const lines = [...rows].sort(byCode).map((r): CLine => {
      const bon = Number((r.pay.componentBreakup.match(/\bBON (-?[\d.]+)/) ?? [])[1] ?? 0), age = ageOn(r.emp.dob, fyStart);
      const payable = bon || (r.pay.bonusEligible ? r0((r.pay.bonusWages * pct) / 100) : 0);
      return {
        code: r.emp.code, name: r.emp.name, father: r.emp.father, over15: age === "" ? true : age >= 15, designation: r.pl.designation, days: bonusDays(r),
        wages: payable ? r.pay.bonusWages : 0, payable, interim: 0, net: payable, paid: bon || "", note: !payable ? "Not eligible" : bon ? dmy(r.pay.paymentDate) : "Not paid with this month's salary",
      };
    });
    return bonusPage({ title: `Bonus Paid to Employees for the month of ${monthLabel(year, month)}`, month: true, establishment: `${both(client.name, ctx.lh.name)}, ${siteAddress(site, client)}`, workingDays: maxDays(rows), pct, lines });
  });
  return official("bonus-form-c-month", ctx, sections.length ? sections : [nil(ctx, "bonus-form-c-month", "Bonus paid")]);
}

// ------------------------------------------------------------------ Form XIV and Form XV: one worker
const person = (key: string, title: string, ctx: PersonCtx, sections: DocSection[]): DocModel => ({ key, title, orientation: "portrait", official: true, letterhead: ctx.lh, sections, fileName: safeFile(`${key}-${ctx.emp.code}`) });
const top = (forms: FormResolver, key: string, state: string, title: string): DocSection => { const f = forms(key, state); return { formNo: upper(f), rule: `(See ${f.ruleRef.replace(/^Rule/, "rule")})`, title }; };
const wage = (pl: PersonCtx["placements"][number]["pl"]) =>
  pl.wageType === "Daily" ? `Rs ${pl.dailyRate.toLocaleString("en-IN")} per day` : `Rs ${r2(pl.basic + pl.da + pl.hra + pl.conveyance + pl.special).toLocaleString("en-IN")} per month`;
const contract = (ctx: PersonCtx, { pl, site, client }: PersonCtx["placements"][number]): [string, Cell][] => [
  ["Name and address of contractor", [ctx.lh.name, ctx.lh.address].filter(Boolean).join(", ")],
  ["Name and address of establishment in/under which contract is carried on", siteAddress(site, client)],
  ["Nature of work and location of work", [site.natureOfWork || pl.designation, site.location || site.name].filter(Boolean).join(", ")],
  ["Name and address of principal employer", [client.name, client.address].filter(Boolean).join(", ")],
];

export function employmentCard(ctx: PersonCtx): DocModel {
  return person("employment-card", "Employment card", ctx, ctx.placements.map((p) => ({
    ...top(ctx.forms, "employment-card", p.site.state, "Employment Card"), newPage: ctx.placements.length > 1, signature: true,
    kv: [...contract(ctx, p),
      ["1. Name of the workman", ctx.emp.name], ["2. Serial number in the register of workmen employed", ctx.emp.code], ["3. Nature of employment/designation", p.pl.designation],
      ["4. Wage rate with particulars of unit, in case of piece work", wage(p.pl)], ["5. Wage period", "Monthly"],
      ["6. Tenure of employment", `From ${dmy(p.pl.doj)}${p.pl.doe ? ` to ${dmy(p.pl.doe)}` : ""}`], ["7. Remarks", p.pl.skill]],
  })));
}

export function serviceCertificate(ctx: PersonCtx): DocModel {
  const p = ctx.placements[0], until = ctx.exit?.date || p.pl.doe;
  const age = ctx.emp.dob ? ageOn(ctx.emp.dob, until || new Date().toISOString().slice(0, 10)) : "";
  return person("service-certificate", "Service certificate", ctx, [{
    ...top(ctx.forms, "service-certificate", p.site.state, "Service Certificate"), signature: true,
    kv: [...contract(ctx, p),
      ["Name and address of the workman", [ctx.emp.name, ctx.emp.permanentAddress || ctx.emp.localAddress].filter(Boolean).join(", ")],
      ["Age or date of birth", ctx.emp.dob ? `${dmy(ctx.emp.dob)} (${age} years)` : ""], ["Identification marks", ctx.emp.identificationMarks ?? ""], ["Father's/Husband's name", ctx.emp.father]],
    table: {
      columns: cols("Sr. No.", "From", "To", "Nature of work done", "Rate of wage (with particulars of unit in case of piece work)", "Remarks"),
      groups: [{ label: "Total period for which employed", from: 1, to: 2 }], numbers: ["1", "2", "3", "4", "5", "6"],
      rows: [["1", dmy(p.pl.doj), dmy(until), p.pl.designation, wage(p.pl), ctx.exit?.reason ?? ""]],
    },
  }]);
}
