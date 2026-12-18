/**
 * Runs the payroll engine on the v19 test pack (Sunrise Facility Services, December 2026,
 * 24 workers in 6 states) and compares every money column with 14_Expected_Payroll_Dec2026.csv.
 */
import { describe, expect, it } from "vitest";
import { calculatePayroll, type ComponentDef, type PayrollInput, type PtSlab, type WageBasis } from "@/lib/payroll/engine";
import { SEED_LWF, SEED_PAY_COMPONENTS, SEED_PT, SEED_STATUTORY, SEED_TAX_CONFIG, SEED_TAX_SLABS } from "@/lib/seeds";
import { bool, num, readCsv } from "./helpers/fixtures";

const components: Record<string, ComponentDef> = {};
for (const c of SEED_PAY_COMPONENTS) components[c.code] = { ...c };
for (const c of readCsv("04_Pay_Components_new.csv")) {
  components[c.Component_Code] = {
    code: c.Component_Code, name: c.Component_Name, type: c.Component_Type as "Earning" | "Deduction",
    calculation: c.Calculation as ComponentDef["calculation"], defaultValue: num(c.Default_Value), prorate: bool(c.Prorate_By_Paid_Days),
    inPf: bool(c.In_PF_Wages), inEsi: bool(c.In_ESI_Wages), inBonus: bool(c.In_Bonus_Wages), taxable: bool(c.Taxable),
  };
}
const byName = (n: string) => Object.values(components).find((c) => c.name === n)!;

const sites = Object.fromEntries(readCsv("02_Sites.csv").map((s) => [s.Site_Name, s]));
const employees = Object.fromEntries(readCsv("09_Employees.csv").map((e) => [e.Employee_ID, e]));
const placements = readCsv("10_Placements.csv");
const attendance = Object.fromEntries(readCsv("11_Attendance_Dec2026_all_sites.csv").map((a) => [a.Employee_ID, a]));
const templateLines = readCsv("06_Template_Lines.csv");
const monthlyInputs = readCsv("17_Manual_Monthly_Inputs_Dec2026.csv");
const advances = readCsv("18_Manual_Advance.csv");
const expected = readCsv("14_Expected_Payroll_Dec2026.csv");

// the v19 pack was made before the new wage definition: PF on Basic + DA
const statutory = { ...SEED_STATUTORY[1], epfWageBasis: "Basic + DA" };
const tax = { ...SEED_TAX_CONFIG, slabs: SEED_TAX_SLABS };

function ptSlabs(state: string): PtSlab[] {
  const p = SEED_PT[state];
  return p.slabs.map(([fromAmount, toAmount, amount, febAmount]) => ({ basis: p.basis, months: p.months, fromAmount, toAmount, amount, febAmount }));
}

function inputFor(empId: string): PayrollInput {
  const p = placements.find((x) => x.Employee.startsWith(empId + " "))!;
  const site = sites[p.Site];
  const e = employees[empId];
  const a = attendance[empId];
  const lwf = SEED_LWF[site.State_Name];
  return {
    month: 12, year: 2026, calendarDays: 31, wageBasis: site.Monthly_Wage_Basis as WageBasis,
    pay: {
      wageType: p.Wage_Type as "Monthly" | "Daily", dailyRate: num(p.Daily_Wage_Rate), basic: num(p.Basic_Rate), da: num(p.DA_Rate),
      hra: num(p.HRA_Rate), conveyance: num(p.Conveyance_Rate), special: num(p.Special_Allowance_Rate),
    },
    attendance: {
      worked: num(a.Days_Worked), weeklyOffs: num(a.Weekly_Offs), holidays: num(a.Paid_Holidays), cl: num(a.CL_Days), sl: num(a.SL_Days),
      el: num(a.EL_Days), paidLeave: num(a.Paid_Leave_Days), lop: num(a.LOP_Days), otHours: num(a.Overtime_Hours),
    },
    templateLines: p.Salary_Template
      ? templateLines.filter((t) => t.Salary_Template === p.Salary_Template).map((t) => ({ component: byName(t.Pay_Component), value: num(t.Comp_Value) }))
      : [],
    monthlyInputs: monthlyInputs.filter((m) => m.Worker.includes(`(${empId})`)).map((m) => ({ component: byName(m["Pay Component"]), amount: num(m.Amount) })),
    advances: advances.filter((x) => x.Worker.includes(`(${empId})`)).map((x, i) => ({
      id: i + 1, kind: x["Entry Type"] as "Salary Advance", balance: num(x["Balance Remaining"]), installment: num(x["Monthly Installment"]),
    })),
    isDisabled: bool(e.Is_Disabled), taxRegime: e.Tax_Regime as "New" | "Old", declared80C: num(e.Declared_80C), otherDeclarations: num(e.Other_Declarations),
    statutory: { ...statutory, lwfEmployee: lwf.employee, lwfEmployer: lwf.employer, lwfMonths: lwf.months },
    ptSlabs: ptSlabs(site.State_Name), tax,
  };
}

const COLS: [string, keyof ReturnType<typeof calculatePayroll>][] = [
  ["Paid days", "paidDays"], ["Monthly rate (contract gross)", "contractGross"], ["Basic", "basic"], ["DA", "da"], ["HRA", "hra"],
  ["Conveyance", "conveyance"], ["Special", "special"], ["OT wages", "otWages"], ["Other earnings", "otherEarnings"], ["Gross", "gross"],
  ["EPF employee", "epfEmployee"], ["ESI employee", "esiEmployee"], ["PT", "pt"], ["LWF employee", "lwfEmployee"], ["TDS", "tds"],
  ["Advance recovery", "advanceDeduction"], ["Other deductions", "otherDeductions"], ["Total deductions", "totalDeductions"], ["Net pay", "netPay"],
  ["EPF employer", "epfEmployer"], ["ESI employer", "esiEmployer"], ["LWF employer", "lwfEmployer"], ["Total CTC", "ctc"],
];

describe("payroll engine vs v19 expected payroll (Dec 2026)", () => {
  it("has all 24 workers in the expected sheet", () => {
    expect(expected).toHaveLength(24);
  });
  for (const row of expected) {
    it(`${row.Employee} ${row.Name} (${row.State})`, () => {
      const res = calculatePayroll(inputFor(row.Employee));
      for (const [col, key] of COLS) {
        expect.soft(res[key], `${row.Employee} ${col}`).toBeCloseTo(num(row[col]), 2);
      }
    });
  }
  it("matches the pack totals (gross 621678.49, net 553980.49)", () => {
    const all = expected.map((r) => calculatePayroll(inputFor(r.Employee)));
    expect(all.reduce((s, r) => s + r.gross, 0)).toBeCloseTo(621678.49, 2);
    expect(all.reduce((s, r) => s + r.netPay, 0)).toBeCloseTo(553980.49, 2);
  });
});
