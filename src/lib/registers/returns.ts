/**
 * Yearly and half-yearly returns as the rules print them:
 * bonus Form D (Payment of Bonus Rules, 1975, rule 5), labour welfare fund (Tamil Nadu Form A, rule 12(4); Karnataka Form D, rule 3A),
 * and Tamil Nadu profession tax Forms 14 and 15 (Tamil Nadu Urban Local Bodies Rules, 2023, rules 277 and 278).
 */
import { monthLabel } from "../format";
import { r2 } from "../payroll/round";
import { bonusLines, groupBy, type BuildCtx } from "./builders";
import type { Cell, DocModel, DocSection } from "./model";
import { cols, ms, N0, N2, official, upper } from "./official";
import type { RegRow } from "./types";

const sum = (rows: RegRow[], f: (r: RegRow) => number) => r2(rows.reduce((s, r) => s + (f(r) || 0), 0));
const owner = (ctx: BuildCtx) => [ms(ctx.lh.name), ctx.lh.address].filter(Boolean).join(", ");
const portrait = (d: DocModel): DocModel => ({ ...d, orientation: "portrait" });
const people = (rows: RegRow[]) => [...groupBy(rows, (r) => r.emp.code).values()];
/** the newest month's row of a worker */
const last = (rs: RegRow[]) => rs.reduce((a, b) => (b.year * 100 + b.month >= a.year * 100 + a.month ? b : a));

// ------------------------------------------------------------------ bonus Form D
export function bonusFormD(ctx: BuildCtx): DocModel {
  const lines = bonusLines(ctx), fy = ctx.fy ?? new Date().getFullYear(), out = lines.filter((l) => !l.eligible).length;
  return portrait(official("bonus-form-d", ctx, [{
    formNo: upper(ctx.forms("bonus-form-d")), rule: "[See rule 5]", title: `Annual Return - Bonus paid to employees for the accounting year ending on the 31-Mar-${fy + 1}`,
    kv: [
      ["1. Name of the establishment and its complete postal address", owner(ctx)], ["2. Nature of industry", "Contract labour / manpower services"], ["3. Name of the employer", ctx.lh.signatory || ctx.lh.name],
      ["4. Total number of employees", lines.length], ["5. Number of employees benefited by bonus payments", lines.filter((l) => l.payable > 0).length],
    ],
    table: {
      columns: cols(["Total amount payable as bonus under section 10 or 11 of the Payment of Bonus Act, 1965, as the case may be", N2], "Settlement, if any, reached under section 18(1) or 12(3) of the Industrial Disputes Act, 1947 with date",
        "Percentage of bonus declared to be paid", ["Total amount of bonus actually paid", N2], "Date on which payment made", "Whether bonus has been paid to all the employees, if not, reasons for non-payment", "Remarks"),
      numbers: ["(1)", "(2)", "(3)", "(4)", "(5)", "(6)", "(7)"],
      rows: [[r2(lines.reduce((s, l) => s + l.payable, 0)), "", `${ctx.bonusPct ?? 8.33}%`, r2(lines.reduce((s, l) => s + l.advancePaid, 0)), "", out ? `${out} not eligible (salary above the limit or under 30 days worked)` : "", ""]],
    },
    signature: true, sign: { right: "Signature of the employer or his agent" },
  }]));
}

// ------------------------------------------------------------------ labour welfare fund
export function lwfFormD(ctx: BuildCtx): DocModel {
  const year = ctx.year ?? new Date().getFullYear(), paid = ctx.rows.filter((r) => r.pay.lwfEmployee > 0 || r.pay.lwfEmployer > 0);
  const sections = [...groupBy(paid, (r) => r.site.state).entries()].flatMap(([state, rows]): DocSection[] => {
    const f = ctx.forms("lwf-form-d", state), ee = sum(rows, (r) => r.pay.lwfEmployee), er = sum(rows, (r) => r.pay.lwfEmployer), n = people(rows).length;
    const list: DocSection = {
      formNo: upper(f), title: `List of employees from whom contribution was realised, ${state}, year ending ${year}`,
      table: {
        columns: cols(["Sl. No.", N0], "Name of the employee", "Designation", "Site", ["Monthly wage", N2], "Month", ["Employee's contribution", N2], ["Employer's contribution", N2]),
        rows: rows.map((r, i): Cell[] => [i + 1, `${r.emp.name} (${r.emp.code})`, r.pl.designation, r.site.name, r.pay.contractGross || r.pay.gross, monthLabel(r.year, r.month, true), r.pay.lwfEmployee, r.pay.lwfEmployer]),
        footer: ["", "Total", "", "", null, "", ee, er],
      },
    };
    if (state === "Karnataka") {
      const each = (g: (r: RegRow) => number) => { const v = [...new Set(rows.map(g))]; return v.length === 1 ? ` @ Rs. ${v[0]}` : ""; };
      const dec = people(ctx.rows.filter((r) => r.site.state === state && r.month === 12)).length;
      return [{
        formNo: upper(f), rule: "(Rule 3A)", title: `KARNATAKA LABOUR WELFARE FUND: STATEMENT OF EMPLOYER'S AND EMPLOYEES' CONTRIBUTION TO BE SENT BY THE EMPLOYER BY 15th January ${year + 1}`,
        kv: [
          ["1) Name & Address of the Establishment. Total no. of units to be mentioned", `${owner(ctx)}. Units: ${new Set(rows.map((r) => r.site.code)).size}`], ["2) Name of the Employer", ctx.lh.signatory || ctx.lh.name],
          [`3) Total No. of the Employees whose names stand in the Establishment Register as on 31st December ${year}`, dec || n], [`4) Employees' Contribution${each((r) => r.pay.lwfEmployee)}`, `Rs ${ee.toLocaleString("en-IN")}`],
          [`5) Employer's Contribution${each((r) => r.pay.lwfEmployer)}`, `Rs ${er.toLocaleString("en-IN")}`], ["6) Total of Items 4 & 5", `Rs ${r2(ee + er).toLocaleString("en-IN")}`],
          ["7) Whether the Contribution is sent by Cheque, Bank Draft, Crossed Demand Draft in favour of Welfare Commissioner, Bangalore", "DD/Cheque No. ..............  Date ..............  Amount Rs ..............  Bank Name .............."],
        ],
        signature: true, sign: { right: "Signature of Employer and Seal" },
      }, list];
    }
    const tn = state === "Tamil Nadu";
    return [{
      formNo: upper(f), rule: tn ? "[See rule 12(4)]" : `(${state} Labour Welfare Fund Rules)`, title: tn ? "Statement Showing Particulars of Contribution Amounts Paid to the Secretary, Tamil Nadu Labour Welfare Board" : "Statement showing particulars of contribution to the labour welfare fund",
      boxes: [["For the year ending", `31-Dec-${year}`, "Registration No.", ctx.lh.raw.lwfRegistration ?? ""]],
      table: {
        columns: cols("Name and address of establishment", ["Total number of employees from whom contribution realized", N0], ["Total amount of employees contribution", N2], ["Total amount of employers contribution", N2], ["Total amount of contribution paid (columns 3 plus 4)", N2], "Remarks"),
        numbers: ["(1)", "(2)", "(3)", "(4)", "(5)", "(6)"], rows: [[owner(ctx), n, ee, er, r2(ee + er), ""]],
      },
      signature: true,
    }, list];
  });
  const none: DocSection = { formNo: upper(ctx.forms("lwf-form-d")), title: "Labour welfare fund statement", paragraphs: ["No LWF was deducted in this year."] };
  return portrait(official("lwf-form-d", ctx, sections.length ? sections : [none]));
}

// ------------------------------------------------------------------ Tamil Nadu profession tax, half-yearly
const PT_TITLE = "RETURN FOR PAYMENT OF TAX ON PROFESSION, TRADE, CALLING AND EMPLOYMENT";
export function ptReturn(ctx: BuildCtx): DocModel {
  const h = ctx.half, period = h ? (h.half === 1 ? `1-Apr-${h.year} to 30-Sep-${h.year}` : `1-Oct-${h.year} to 31-Mar-${h.year + 1}`) : ctx.label;
  const raw = ctx.lh.raw, ptnan = raw.ptRegistration ?? "";
  const slabs = [...(ctx.ptSlabs ?? [])].sort((a, b) => a.from - b.from);
  const sections = [...groupBy(ctx.rows.filter((r) => r.site.state === "Tamil Nadu"), (r) => r.site.ptLocalBody || "").entries()].flatMap(([body, rows]): DocSection[] => {
    const list = people(rows).map((rs) => ({ r: last(rs), gross: sum(rs, (r) => r.pay.gross), tax: sum(rs, (r) => r.pay.pt) })).sort((a, b) => a.r.emp.code.localeCompare(b.r.emp.code, "en", { numeric: true }));
    const taxed = list.filter((x) => x.tax > 0), tax = r2(taxed.reduce((s, x) => s + x.tax, 0)), office = (body || "........................ Town Panchayat/Municipal Council/Municipal Corporation").toUpperCase();
    // a worker belongs to the slab of the tax deducted, else to the slab of the income
    const slabOf = (x: (typeof list)[number]) => { const i = x.tax > 0 ? slabs.findIndex((s) => s.tax === x.tax) : -1; return i >= 0 ? i : slabs.findLastIndex((s) => x.gross >= s.from); };
    const per = slabs.map((_, i) => list.filter((x) => slabOf(x) === i));
    const chennai = /chennai/i.test(body);
    return [{
      formNo: "FORM 14", rule: "[See rule 277 (3) and (5)]", title: `${PT_TITLE} - ${office}`,
      boxes: [["Zone Number", "", "Ward Number", ""], ["Bill Number", "", "Half-year", period]],
      kv: [
        ["1. Name (Individual / Trade / Firm / Company / Organization / Professional)", ctx.lh.name], ["(a) Existing Profession Tax New Account Number (PTNAN)", ptnan], ["(b) PAN Number", raw.panNo ?? ""], ["(c) Existing Half-year tax", ""],
        ["2. Address: Location, Area, Pin Code", ctx.lh.address], ["3. Contact Person's Name, Mobile Number, Email address", ctx.lh.signatory], ["(a) GST (TIN No.)", raw.gstin ?? ""],
        ["4. Nature of profession (in brief)", "Contract labour / manpower services"], ["5. Category", "Private Enterprise (PE)"], ["6. Drawing Officer Name, Mobile Number and e-mail ID", ctx.lh.signatory],
        ["7. Date of commencement of trade/business/profession", ""], ["8. Half-yearly gross income (average of the two half-years under the previous financial year, proof to be enclosed)", ""],
        ["9. Amount of half-year tax to be paid", `Rs ${tax.toLocaleString("en-IN")} (${taxed.length} employees)`], ["10. Whether all the tax amounts due for the previous half-years have been paid. If not, whether return has been filed for arrears of tax due", ""],
        ["11. Details of Challan, Demand Draft/Cheque, online payment for the half-yearly tax", ""], ["12. Name and address of employees who have worked", "List attached"], ["13. Name and address of employers/executives who have worked", ""],
      ],
      table: {
        columns: cols(["Sl. No.", N0], "From", "To", ["Half-Yearly Tax", N2], "Number of Employers", ["Number of Employees", N0], ["Total tax to be paid", N2]),
        groups: [{ label: "Average Half-Yearly Income", from: 1, to: 2 }],
        rows: slabs.map((s, i): Cell[] => [i + 1, i ? `Rs. ${s.from.toLocaleString("en-IN")}` : "Upto", i < slabs.length - 1 && s.to ? `Rs. ${s.to.toLocaleString("en-IN")}` : "and above", s.tax, "", per[i].length, r2(per[i].reduce((a, x) => a + x.tax, 0))]),
        footer: ["", "Total", "", null, "", list.length, tax], empty: "No half-yearly slabs are entered under Masters, Professional tax slabs",
      },
      paragraphs: ["CERTIFICATE: I certify that the particulars given above are true to the best of my knowledge."], signature: true, sign: { right: "Signature of the assessee" },
    }, {
      formNo: "FORM 15", rule: "[See rule 278 (1) (a) and (5)]", title: `RETURN FOR RECOVERY OF PROFESSION TAX FROM THE EMPLOYEES AND OFFICERS FOR THE HALF-YEAR PERIOD ${period} - ${office}`,
      boxes: [["Name of the Company/Organization with address", owner(ctx)], ["Existing Profession Tax New Account Number (PTNAN)", ptnan]],
      table: {
        columns: cols(["Sl. No.", N0], "Name and designation of the employee or officer", ["Gross half-yearly Income", N2], ["Amount of tax deducted and paid", N2], "Details of challan if paid in cash in the municipal office or the cheque/demand draft number, or proof of online payment as per which amount is remitted"),
        numbers: ["(1)", "(2)", "(3)", "(4)", "(5)"], rows: taxed.map((x, i): Cell[] => [i + 1, `${x.r.emp.name} (${x.r.emp.code}), ${x.r.pl.designation}`, x.gross, x.tax, ""]),
        footer: ["", "Total", r2(taxed.reduce((s, x) => s + x.gross, 0)), tax, ""], empty: `No profession tax was deducted in the half-year ${period}`,
      },
      paragraphs: ["Number of employees for whom half-yearly tax was deducted and paid in the immediate previous half-year: ...............     Tax Paid, in Rupees: ...............", "(Enclose copy of receipt for such payment)"],
      signature: true, sign: { right: "Signature of the assessee" },
    }, ...(chennai ? [{
      formNo: "FORM 15", rule: "[See rule 278 (1) (a) and (5)]", title: `${PT_TITLE} - ${office}`,
      boxes: [["Name of the Trade / Company / Organization with address", owner(ctx)], ["Existing Profession Tax New Account Number (PTNAN No.)", ptnan]],
      table: {
        columns: cols(["Sl. No.", N0], "Employment type (Employer / Employee)", "Employer / Employee Name", "Employee ID (If any)", "Gender", "Email ID", "Mobile No.", "PAN No.", "Department", "Designation", ["Half-Yearly Gross Income", N2]),
        numbers: Array.from({ length: 11 }, (_, i) => `(${i + 1})`), empty: `No profession tax was deducted in the half-year ${period}`,
        rows: taxed.map((x, i): Cell[] => [i + 1, "Employee", x.r.emp.name, x.r.emp.code, x.r.emp.gender, x.r.emp.email ?? "", x.r.emp.mobile ?? "", x.r.emp.pan, ctx.departments?.[x.r.emp.departmentId ?? 0] ?? "", x.r.pl.designation, x.gross]),
      },
    } satisfies DocSection] : [])];
  });
  const none: DocSection = { formNo: "FORM 14", rule: "[See rule 277 (3) and (5)]", title: PT_TITLE, paragraphs: [`No payroll for Tamil Nadu sites in the half-year ${period}.`] };
  return official("pt-return", { ...ctx, label: period }, sections.length ? sections : [none]);
}
