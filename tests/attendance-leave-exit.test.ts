import { describe, expect, it } from "vitest";
import { buildMuster, parseAttendanceCsv } from "@/lib/attendance";
import { calculateExit, leaveAccrued } from "@/lib/leave-exit";
import { SEED_LEAVE } from "@/lib/seeds";
import { dmy, num, readCsv, readText } from "./helpers/fixtures";

const placements = readCsv("10_Placements.csv");
const sites = readCsv("02_Sites.csv");
const siteCodeByName = Object.fromEntries(sites.map((s) => [s.Site_Name, s.Site_Code]));
const placed = new Set(placements.map((p) => `${p.Employee.split(" ")[0]}|${siteCodeByName[p.Site]}`));
const ctx = {
  siteExists: (c: string) => sites.some((s) => s.Site_Code === c),
  employeeExists: (c: string) => placements.some((p) => p.Employee.startsWith(c + " ")),
  placedAtSite: (e: string, s: string) => placed.has(`${e}|${s}`),
};

describe("attendance upload", () => {
  it("accepts the 24-row December file (15 columns)", () => {
    const r = parseAttendanceCsv(readText("11_Attendance_Dec2026_all_sites.csv"), ctx);
    expect(r.errors).toEqual([]);
    expect(r.rows).toHaveLength(24);
    expect(r.format).toBe("15-column");
  });
  it("rejects each of the 6 error rows with a reason", () => {
    const r = parseAttendanceCsv(readText("12_Attendance_Dec2026_errors.csv"), ctx);
    expect(r.rows).toHaveLength(0);
    expect(r.errors.map((e) => e.message)).toEqual([
      "Unknown employee FT-E999",
      "33 days in a 31-day month",
      "Days or hours cannot be negative",
      "Unknown site FT-XX-99",
      "Worker FT-E001 is not placed at site FT-KA-01",
      "Wage_Month is missing or not a month name",
    ]);
  });
  it("accepts the old 12-column file", () => {
    const r = parseAttendanceCsv(readText("13_Attendance_Dec2026_old_12col_KL.csv"), ctx);
    expect(r.errors).toEqual([]);
    expect(r.format).toBe("12-column");
    expect(r.rows[0]).toMatchObject({ employeeCode: "FT-E022", worked: 26, weeklyOffs: 4, holidays: 1, cl: 0 });
  });
  it("builds a 31-day muster with Sunday offs and Christmas", () => {
    // Dec 2026: Sundays are 6, 13, 20, 27; 25 Dec is a holiday
    const m = buildMuster({ year: 2026, month: 12, weeklyOffDay: 0, holidays: [25], worked: 25, weeklyOffs: 4, paidHolidays: 1, cl: 1, sl: 0, el: 0, paidLeave: 0, lop: 0 });
    expect(m).toHaveLength(31);
    expect([m[5], m[12], m[19], m[26]]).toEqual(["WO", "WO", "WO", "WO"]);
    expect(m[24]).toBe("PH");
    expect(m.filter((c) => c === "P")).toHaveLength(25);
    expect(m.filter((c) => c === "CL")).toHaveLength(1);
  });
});

describe("leave balances (15_Expected_Leave_Balances_2026.csv)", () => {
  const att = Object.fromEntries(readCsv("11_Attendance_Dec2026_all_sites.csv").map((a) => [a.Employee_ID, a]));
  for (const row of readCsv("15_Expected_Leave_Balances_2026.csv")) {
    it(`${row.Employee} ${row["Leave type"]}`, () => {
      const [days, rule] = SEED_LEAVE[row.State][row["Leave type"] as "CL" | "SL" | "EL"];
      const a = att[row.Employee];
      const acc = leaveAccrued(rule, days, 12, num(a.Days_Worked));
      expect(acc).toBeCloseTo(num(row.Accrued), 1);
      const taken = num(a[`${row["Leave type"]}_Days`]);
      expect(Math.round((acc - taken) * 10) / 10).toBeCloseTo(num(row.Closing), 1);
    });
  }
});

describe("exit and full and final (16_Expected_Exit_FT-E010.csv)", () => {
  it("FT-E010 after 8 years", () => {
    const exp = readCsv("16_Expected_Exit_FT-E010.csv")[0];
    const r = calculateExit({
      dateOfJoining: dmy("01-Jan-2019"), exitDate: dmy("31-Dec-2026"), exitReason: "Resigned",
      monthlyBasicDa: 17500, elBalance: 1.3, pendingAdvance: 0, noticeDaysShort: 0,
    });
    expect(r.serviceDays).toBe(num(exp.svc_days));
    expect(r.fullYears).toBe(num(exp.full_years));
    expect(r.gratuity).toBe(num(exp.gratuity));
    expect(r.leaveEncashment).toBe(num(exp.encash));
    expect(r.bonusMonths).toBe(num(exp.bonus_months));
    expect(r.bonusDue).toBe(num(exp.bonus));
    expect(r.netSettlement).toBe(num(exp.net));
  });
  it("no gratuity under 5 years", () => {
    const r = calculateExit({ dateOfJoining: dmy("01-Apr-2025"), exitDate: dmy("31-Dec-2026"), exitReason: "Resigned", monthlyBasicDa: 15500, elBalance: 0, pendingAdvance: 1000, noticeDaysShort: 0 });
    expect(r.gratuity).toBe(0);
    expect(r.netSettlement).toBe(r.bonusDue - 1000);
  });
});
