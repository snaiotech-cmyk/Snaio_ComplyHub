/**
 * CLM auditor export: one Excel workbook with fixed sheets and columns that a client's CLM / audit
 * application can import (layout documented in docs/CLM_EXPORT.md). Built from register rows, so full
 * payroll and Quick Generate give the same file.
 */
import { monthLabel } from "../format";
import { r2 } from "../payroll/round";
import type { Letterhead } from "../services/snapshot";
import type { PlainSheet } from "./render-xlsx";
import type { RegRow } from "./types";

export const CLM_VERSION = "1.0";

const ym = (r: RegRow) => `${r.year}-${String(r.month).padStart(2, "0")}`;

export function clmSheets(rows: RegRow[], lh: Letterhead): PlainSheet[] {
  const c = lh.raw;
  const sites = [...new Map(rows.map((r) => [r.site.code, r])).values()];
  const emps = [...new Map(rows.map((r) => [`${r.emp.code}|${r.site.code}`, r])).values()];
  const blocks = [...new Map(rows.map((r) => [r.periodKey, rows.filter((x) => x.periodKey === r.periodKey)])).values()];
  const s = (rs: RegRow[], f: (r: RegRow) => number) => r2(rs.reduce((n, r) => n + (f(r) || 0), 0));
  return [
    {
      name: "Contractor", headers: ["Field", "Value"], note: `CLM export format ${CLM_VERSION}`,
      rows: [
        ["Format version", CLM_VERSION], ["Contractor name", lh.name], ["Address", lh.address], ["PAN", c.panNo ?? ""], ["GSTIN", c.gstin ?? ""],
        ["EPF establishment code", c.pfCode ?? ""], ["ESIC employer code", c.esiCode ?? ""], ["CLRA licence no", c.contractorLicenceNo ?? ""],
        ["Licence valid till", c.licenceValidTill ?? ""], ["PT registration", c.ptRegistration ?? ""], ["LWF registration", c.lwfRegistration ?? ""],
        ["Authorised signatory", lh.signatory], ["Generated at", new Date().toISOString().slice(0, 19).replace("T", " ")],
      ],
    },
    {
      name: "Sites", headers: ["Site_Code", "Site_Name", "Principal_Employer", "PE_Registration_No", "Contract_No", "State", "Site_Address", "Nature_of_Work", "Site_Licence_No", "Months"],
      rows: sites.map((r) => [r.site.code, r.site.name, r.client.name, r.client.peRegNo, r.client.contractNo, r.site.state, r.site.address, r.site.natureOfWork || r.client.natureOfWork,
        r.site.licenceNo, [...new Set(rows.filter((x) => x.site.code === r.site.code).map(ym))].sort().join(" ")]),
    },
    {
      name: "Employees", textCols: [0, 10, 11],
      headers: ["Employee_ID", "Name", "Father_Spouse_Name", "Gender", "Date_of_Birth", "Site_Code", "Designation", "Skill", "Date_of_Joining", "Date_of_Exit", "UAN", "ESI_No"],
      rows: emps.map((r) => [r.emp.code, r.emp.name, r.emp.father, r.emp.gender, r.emp.dob, r.site.code, r.pl.designation, r.pl.skill, r.pl.doj, r.pl.doe, r.emp.uan, r.emp.esiNo]),
    },
    {
      name: "Attendance", textCols: [2],
      headers: ["Wage_Month", "Site_Code", "Employee_ID", "Days_Worked", "Weekly_Offs", "Paid_Holidays", "Paid_Leave", "LOP_Days", "Paid_Days", "OT_Hours", ...Array.from({ length: 31 }, (_, i) => `D${i + 1}`)],
      rows: rows.map((r) => [ym(r), r.site.code, r.emp.code, r.att?.worked ?? null, r.att?.weeklyOffs ?? null, r.att?.holidays ?? null,
        r.att ? r2(r.att.cl + r.att.sl + r.att.el + (r.att.cl + r.att.sl + r.att.el ? 0 : r.att.paidLeave)) : null, r.att?.lop ?? null, r.pay.paidDays, r.pay.otHours,
        ...Array.from({ length: 31 }, (_, i) => r.muster[i] ?? "")]),
    },
    {
      name: "Wages", textCols: [2],
      headers: ["Wage_Month", "Site_Code", "Employee_ID", "Rate_Basic_DA", "Basic", "DA", "HRA", "Other_Allowances", "OT_Wages", "Gross", "EPF_Employee", "ESI_Employee", "PT", "LWF_Employee", "TDS",
        "Advance_Fine", "Other_Deductions", "Total_Deductions", "Net_Pay", "Payment_Date", "Payment_Ref"],
      rows: rows.map((r) => [ym(r), r.site.code, r.emp.code, r.pl.wageType === "Daily" ? r2(r.pl.dailyRate * 26) : r2(r.pl.basic + r.pl.da), r.pay.basic, r.pay.da, r.pay.hra,
        r2(r.pay.conveyance + r.pay.special + r.pay.otherEarnings), r.pay.otWages, r.pay.gross, r.pay.epfEmployee, r.pay.esiEmployee, r.pay.pt, r.pay.lwfEmployee, r.pay.tds,
        r2(r.pay.advanceDeduction + r.pay.fineDeduction), r.pay.otherDeductions, r.pay.totalDeductions, r.pay.netPay, r.pay.paymentDate, r.pay.paymentRef]),
    },
    {
      name: "Statutory", textCols: [2],
      headers: ["Wage_Month", "Site_Code", "Employee_ID", "PF_Wages", "EPF_Employee", "EPF_Employer", "ESI_Wages", "ESI_Employee", "ESI_Employer", "PT", "LWF_Employee", "LWF_Employer", "TDS", "Bonus_Wages", "Bonus_Eligible"],
      rows: rows.map((r) => [ym(r), r.site.code, r.emp.code, r.pay.pfWages, r.pay.epfEmployee, r.pay.epfEmployer, r.pay.esiWages, r.pay.esiEmployee, r.pay.esiEmployer, r.pay.pt,
        r.pay.lwfEmployee, r.pay.lwfEmployer, r.pay.tds, r.pay.bonusWages, r.pay.bonusEligible ? "Y" : "N"]),
    },
    {
      name: "Summary",
      headers: ["Wage_Month", "Month_Name", "Site_Code", "Status", "Workers", "Men", "Women", "Gross", "Net_Pay", "PF_Total", "ESI_Total", "PT", "LWF_Total", "TDS", "Missing_UAN", "Missing_ESI"],
      rows: blocks.map((b) => {
        const r = b[0];
        return [ym(r), monthLabel(r.year, r.month), r.site.code, r.status, b.length, b.filter((x) => !x.emp.gender.startsWith("F")).length, b.filter((x) => x.emp.gender.startsWith("F")).length,
          s(b, (x) => x.pay.gross), s(b, (x) => x.pay.netPay), s(b, (x) => x.pay.epfEmployee + x.pay.epfEmployer), s(b, (x) => x.pay.esiEmployee + x.pay.esiEmployer),
          s(b, (x) => x.pay.pt), s(b, (x) => x.pay.lwfEmployee + x.pay.lwfEmployer), s(b, (x) => x.pay.tds),
          b.filter((x) => x.pay.epfEmployee > 0 && !x.emp.uan).length, b.filter((x) => x.pay.esiWages > 0 && !x.emp.esiNo).length];
      }),
    },
  ];
}
