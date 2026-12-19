import ExcelJS from "exceljs";
import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { DOC_DEFS } from "@/lib/docs";
import { bonusLines, PERIOD_BUILDERS, type BuildCtx } from "@/lib/registers/builders";
import { employmentRegister, formXxiv, overtimeRegister, wageRegister, wageSlips } from "@/lib/registers/clra";
import { bonusFormD, lwfFormD, ptReturn } from "@/lib/registers/returns";
import { staticResolver, rangeFor } from "@/lib/registers/load";
import { fmtCell } from "@/lib/registers/model";
import { accidentBook, bonusYear, equalRemuneration, maternityMuster } from "@/lib/registers/official";
import { PERSON_BUILDERS } from "@/lib/registers/person";
import { renderPdf, winAnsi } from "@/lib/registers/render-pdf";
import { plainXlsx, renderXlsx } from "@/lib/registers/render-xlsx";
import type { RegRow } from "@/lib/registers/types";
import { letterheadFrom } from "@/lib/services/snapshot";

const lh = letterheadFrom({ companyName: "Test Manpower Services", companyAddress: "1 Main Road, Chennai", panNo: "ABCDE1234F", gstin: "33ABCDE1234F1Z5", pfCode: "TNMAS0001", esiCode: "51000123", ptRegistration: "PT-77", lwfRegistration: "LWF-88", authorisedSignatory: "A. Owner" });

function row(o: { code: string; name: string; gender?: string; state?: string; site?: string; y?: number; m?: number; gross?: number; lwf?: number; bonusWages?: number; eligible?: boolean; worked?: number; designation?: string; basic?: number; breakup?: string; dob?: string }): RegRow {
  const y = o.y ?? 2026, m = o.m ?? 11, gross = o.gross ?? 15000;
  return {
    periodKey: `${o.site ?? "S1"}-${y}-${m}`, year: y, month: m, status: "Approved",
    site: { code: o.site ?? "S1", name: `Site ${o.site ?? "S1"}`, address: "Plot 4", location: "Guindy", state: o.state ?? "Tamil Nadu", natureOfWork: "Housekeeping", licenceNo: "L-1", weeklyOffDay: "Sunday", ptLocalBody: "" },
    client: { code: "C1", name: "Client One", address: "Client road", peRegNo: "PE-1", contractNo: "K-9", contractStart: "2026-01-01", contractEnd: "2027-12-31", natureOfWork: "Facility" },
    emp: { code: o.code, name: o.name, father: "Father", gender: o.gender ?? "Male", dob: o.dob ?? "1990-05-01", permanentAddress: "Village", localAddress: "Town", uan: "100200300400", esiNo: "5100", bankName: "SBI", account: "1234567890", ifsc: "SBIN0001", pan: "" },
    pl: { designation: o.designation ?? "Housekeeper", skill: "Unskilled", doj: "2025-04-01", doe: "", wageType: "Monthly", dailyRate: 0, basic: o.basic ?? 12000, da: 3000, hra: 0, conveyance: 0, special: 0 },
    att: { worked: o.worked ?? 26, weeklyOffs: 4, holidays: 0, cl: 0, sl: 0, el: 0, paidLeave: 0, lop: 0, otHours: 0, remarks: "" },
    pay: {
      paidDays: 30, otHours: 0, contractGross: gross, basic: 12000, da: 3000, hra: 0, conveyance: 0, special: 0, otWages: 0, otherEarnings: 0, gross, pfWages: 15000, esiWages: gross,
      epfEmployee: 1800, esiEmployee: 113, pt: 0, lwfEmployee: o.lwf ?? 0, tds: 0, advanceDeduction: 0, fineDeduction: 0, otherDeductions: 0, totalDeductions: 1913 + (o.lwf ?? 0),
      netPay: gross - 1913 - (o.lwf ?? 0), epfEmployer: 1800, esiEmployer: 488, lwfEmployer: (o.lwf ?? 0) * 2, componentBreakup: o.breakup ?? "", paymentDate: "2026-12-07", paymentRef: "UTR1",
      bonusWages: o.bonusWages ?? 0, bonusEligible: o.eligible ?? false,
    },
    muster: Array(30).fill("P"),
  };
}

const ctx = (rows: RegRow[], extra: Partial<BuildCtx> = {}): BuildCtx => ({ rows, lh, forms: staticResolver, label: "Nov 2026", ...extra });

describe("document builders", () => {
  it("has a builder for every document in the list", () => {
    for (const d of DOC_DEFS) {
      const has = d.scope === "worker" || d.scope === "exit" || d.scope === "joining" ? PERSON_BUILDERS[d.key] : PERIOD_BUILDERS[d.key];
      expect(has, d.key).toBeTruthy();
    }
  });

  it("prints the state's own form number per site (Form XXVII in Tamil Nadu, XVII elsewhere)", () => {
    const doc = wageRegister(ctx([row({ code: "E1", name: "A" }), row({ code: "E2", name: "B", state: "Karnataka", site: "S2" })]));
    expect(doc.sections.map((s) => s.formNo)).toEqual(["FORM No. XXVII", "FORM XVII"]);
    const [tn, ka] = doc.sections.map((x) => x.table!);
    expect([tn.columns.length, tn.numbers!.length, tn.rows[0].length, tn.footer!.length]).toEqual([24, 24, 24, 24]);
    expect([tn.footer![15], tn.footer![21]]).toEqual([15000, 13087]);
    expect([ka.columns.length, ka.numbers!.length, ka.rows[0].length, ka.footer!.length]).toEqual([16, 16, 16, 16]);
    expect(ka.rows[0][12]).toBe("1,913 (PF 1,800, ESI 113)");
  });

  it("wage slips: Form XXVIII in Tamil Nadu, Form XIX elsewhere, with deductions and net pay", () => {
    const [a, b] = wageSlips(ctx([row({ code: "E1", name: "A" }), row({ code: "E2", name: "B", state: "Karnataka", site: "S2" })])).sections;
    expect(a.formNo).toBe("FORM No. XXVIII");
    expect(a.table!.footer).toEqual(["(g) Gross wages", 15000, "Net amount paid", 13087]);
    expect(a.table!.rows[5][3]).toBe(1913);
    expect(b.formNo).toBe("FORM XIX");
    expect(b.kv!.map(([k]) => k[0])).toEqual(["1", "2", "3", "4", "5", "6", "7"]);
    expect(b.kv![6][1]).toBe("13,087.00");
  });

  it("register of employment: Form XXVI per month with daily hours, Form XIII per site", () => {
    const r = row({ code: "E1", name: "A" }), k = row({ code: "E2", name: "B", state: "Karnataka", site: "S2" });
    r.muster[1] = "HD"; r.muster[2] = "WO"; k.pl.doe = "2026-11-30";
    const doc = employmentRegister(ctx([r, row({ code: "E1", name: "A", m: 10 }), k], { otDays: [{ empCode: "E1", siteCode: "S1", day: "2026-11-01", hours: 2 }], exitReasons: { "E2|S2": "Resigned" } }));
    expect(doc.sections.map((x) => x.formNo)).toEqual(["FORM No. XXVI", "FORM No. XXVI", "FORM XIII"]);
    const t = doc.sections[0].table!;
    expect(t.columns).toHaveLength(13 + 30);
    expect(t.numbers).toHaveLength(43);
    expect(t.rows[0]).toHaveLength(43);
    expect(t.rows[0].slice(9, 13)).toEqual(["10", "4", "WO", "8"]);
    expect(doc.sections[2].table!.columns).toHaveLength(12);
    expect(doc.sections[2].table!.rows[0][10]).toBe("Resigned");
  });

  it("Form XXIII lists overtime with its dates, or says there was none", () => {
    const r = row({ code: "E1", name: "A" }); r.pay.otHours = 8; r.pay.otWages = 1000;
    const t = overtimeRegister(ctx([r], { otDays: [{ empCode: "E1", siteCode: "S1", day: "2026-11-05", hours: 8 }] })).sections[0].table!;
    expect(t.rows[0].slice(5, 10)).toEqual(["5 (8 h)", 8, 62.5, 125, 1000]);
    expect(overtimeRegister(ctx([row({ code: "E1", name: "A" })])).sections[0].table).toMatchObject({ rows: [], empty: "No overtime worked in the month of November 2026" });
  });

  it("Form XXIV: men and women, man-days and wages for the half-year", () => {
    const rows = [
      row({ code: "E1", name: "A", m: 7 }), row({ code: "E2", name: "B", gender: "Female", m: 7 }),
      row({ code: "E1", name: "A", m: 8 }), row({ code: "E2", name: "B", gender: "Female", m: 8 }), row({ code: "E3", name: "C", m: 8 }),
    ];
    const s = formXxiv(ctx(rows, { half: { year: 2026, half: 2 } })).sections[0];
    expect(s.formNo).toBe("FORM XXIV");
    expect(s.boxes![0][1]).toBe("31-Dec-2026");
    const at = (n: string) => String(s.kv!.find(([k]) => k.startsWith(n))![1]);
    expect(at("6.")).toMatch(/Men: 2 .*Women: 1 .*Total: 3/);
    expect(at("8.")).toMatch(/Men: 78 .*Women: 52 .*Total: 130/);
    expect(at("9.")).toContain("Total: Rs 75,000");
    expect(at("(b) the contractor")).toBe("52");
  });

  it("Tamil Nadu profession tax: Form 14 per slab, Form 15 and Chennai's employee list", () => {
    const a = row({ code: "E1", name: "A", m: 9, gross: 25000 }), b = row({ code: "E2", name: "B", m: 9, gross: 15000 }), other = row({ code: "E3", name: "C", m: 9, state: "Karnataka", site: "S2" });
    for (const r of [a, b]) r.site.ptLocalBody = "Greater Chennai Corporation";
    a.pay.pt = 180; other.pay.pt = 200; Object.assign(a.emp, { mobile: "9000000001", departmentId: 4 });
    const doc = ptReturn(ctx([a, b, other], { half: { year: 2026, half: 1 }, ptSlabs: [{ from: 0, to: 21000, tax: 0 }, { from: 21001, to: 30000, tax: 180 }, { from: 30001, to: 0, tax: 425 }], departments: { 4: "Operations" } }));
    expect(doc.sections.map((x) => x.formNo)).toEqual(["FORM 14", "FORM 15", "FORM 15"]);
    const [f14, f15, list] = doc.sections.map((x) => x.table!);
    expect(f14.rows.map((r) => [r[5], r[6]])).toEqual([[1, 0], [1, 180], [0, 0]]);
    expect(f14.footer!.slice(5)).toEqual([2, 180]);
    expect(f15.rows).toEqual([[1, "A (E1), Housekeeper", 25000, 180, ""]]);
    expect(list.rows[0].slice(6, 11)).toEqual(["9000000001", a.emp.pan, "Operations", "Housekeeper", 25000]);
    expect(ptReturn(ctx([b], { half: { year: 2026, half: 1 } })).sections).toHaveLength(3);
  });

  it("ER Form D groups by category and counts men and women", () => {
    const doc = equalRemuneration(ctx([row({ code: "E1", name: "A" }), row({ code: "E2", name: "B", gender: "Female" }), row({ code: "E3", name: "C", designation: "Guard", basic: 13000 })]));
    const rows = doc.sections[0].table!.rows;
    // one line per skill level, every designation named, the lowest and the highest rate
    expect(rows).toHaveLength(1);
    expect(rows[0][1]).toBe("Housekeeper / Guard");
    expect(rows[0].slice(2, 4)).toEqual([2, 1]);
    expect(String(rows[0][4])).toMatch(/^\d+ to \d+$/);
    expect(doc.sections[0].boxes!.map((b) => b[3])).toEqual([2, 1]);
  });

  it("ESI Form 11 prints NIL without accidents and one line per accident", () => {
    expect(accidentBook(ctx([])).sections[0].table!.rows).toHaveLength(0);
    const doc = accidentBook(ctx([], {
      accidents: [{ date: "2026-11-03", time: "10:30", empCode: "E1", empName: "A", esiNo: "5100", gender: "Male", dob: "1990-01-01", designation: "Fitter", siteCode: "S1", shiftDepartment: "General, Maintenance", place: "Bay 2", activity: "Lifting", cause: "Slipped", injury: "Sprain", witnesses: "X", reportedOn: "2026-11-04", remarks: "" }],
    }));
    const r = doc.sections[0].table!.rows[0];
    expect([r[10], r[11]]).toEqual(["03-Nov-2026", "10:30"]);
    expect(r[7]).toBe("General, Maintenance, Fitter");
  });

  it("Maternity Form A lists women workers and their maternity record", () => {
    const doc = maternityMuster(ctx([row({ code: "E1", name: "A" }), row({ code: "E2", name: "Beena", gender: "Female" })], {
      maternity: [{ empCode: "E2", siteCode: "S1", noticeDate: "2026-09-01", proofOfPregnancyDate: "2026-09-02", leaveFrom: "2026-10-01", leaveTo: "2027-03-17", eventType: "Delivery", eventDate: "2026-10-20", proofOfEventDate: "2026-10-25", advancePaidOn: "2026-10-01", advanceAmount: 20000, balancePaidOn: "", balanceAmount: 0, medicalBonusPaidOn: "", medicalBonusAmount: 0, nominee: "Husband", dischargeDate: "", remarks: "" }],
    }));
    const rows = doc.sections[0].table!.rows;
    // every worker is listed; only the women's columns are filled
    expect(rows.map((r) => r[2])).toEqual(["A", "Beena"]);
    expect(rows[0].slice(3).every((v) => v === "")).toBe(true);
    expect(rows[1][17]).toBe("01-Oct-2026, Rs 20,000");
  });

  it("LWF statement uses the state's form (Form A in Tamil Nadu) and adds a per-worker annexure", () => {
    const doc = lwfFormD(ctx([row({ code: "E1", name: "A", lwf: 20, m: 12 }), row({ code: "E2", name: "B", lwf: 0, m: 12 })], { year: 2026 }));
    expect(doc.sections[0]).toMatchObject({ formNo: "FORM A", rule: "[See rule 12(4)]" });
    expect(doc.sections[0].table!.rows[0].slice(1, 5)).toEqual([1, 20, 40, 60]);
    const ka = lwfFormD(ctx([row({ code: "E1", name: "A", lwf: 50, m: 12, state: "Karnataka" })], { year: 2026 })).sections[0];
    expect(ka.kv!.map(([, v]) => v).slice(2, 6)).toEqual([1, "Rs 50", "Rs 100", "Rs 150"]);
    expect(doc.sections[1].table!.rows).toHaveLength(1);
  });
});

describe("Payment of Bonus forms", () => {
  const year = Array.from({ length: 12 }, (_, i) => i);
  const fyRows = [
    // eligible, bonus wages 7,000 x 12 = 84,000; Rs 500 paid monthly as BON
    ...year.map((i) => row({ code: "E1", name: "A", y: i < 9 ? 2026 : 2027, m: ((i + 3) % 12) + 1, bonusWages: 7000, eligible: true, breakup: i === 0 ? "BON 500" : "" })),
    // higher minimum wage used as ceiling: 9,000 a month for 2 months
    ...[0, 1].map((i) => row({ code: "E2", name: "B", m: 4 + i, bonusWages: 9000, eligible: true })),
    // under 30 days in the year: not eligible
    row({ code: "E3", name: "C", m: 4, bonusWages: 7000, eligible: true, worked: 10 }),
    // salary above the eligibility limit
    row({ code: "E4", name: "D", m: 4, gross: 30000, eligible: false }),
  ];
  // E3 had only 10 days
  fyRows[fyRows.length - 2].att!.weeklyOffs = 0;

  it("calculates 8.33% of bonus wages, the Rs 100 minimum and the 30-day rule", () => {
    const lines = Object.fromEntries(bonusLines(ctx(fyRows, { fy: 2026 })).map((l) => [l.code, l]));
    expect(lines.E1.bonusWages).toBe(84000);
    expect(lines.E1.payable).toBe(6997);
    expect(lines.E1.advancePaid).toBe(500);
    expect(lines.E1.net).toBe(6497);
    expect(lines.E2.payable).toBe(1499);
    expect(lines.E3.eligible).toBe(false);
    expect(lines.E4.payable).toBe(0);
  });

  it("uses the declared percentage", () => {
    const l = bonusLines(ctx(fyRows, { fy: 2026, bonusPct: 20 })).find((x) => x.code === "E1")!;
    expect(l.payable).toBe(16800);
  });

  it("Form C and Form D carry the totals", () => {
    const c = bonusYear(ctx(fyRows, { fy: 2026 }));
    expect(c.sections[0].formNo).toBe("FORM NO: C");
    expect(c.sections[0].table!.rows).toHaveLength(4);
    const d = bonusFormD(ctx(fyRows, { fy: 2026 }));
    const kv = Object.fromEntries(d.sections[0].kv!);
    expect(kv["4. Total number of employees"]).toBe(4);
    expect(kv["5. Number of employees benefited by bonus payments"]).toBe(2);
    expect(d.sections[0].table!.columns).toHaveLength(7);
    expect(d.sections[0].table!.rows[0][0]).toBe(6997 + 1499);
  });
});

describe("renderers", () => {
  const rows = [row({ code: "E1", name: "Ravi Kumar" }), row({ code: "E2", name: "Meena", gender: "Female", state: "Karnataka", site: "S2" })];

  it("every period document renders to PDF and Excel", async () => {
    for (const [key, build] of Object.entries(PERIOD_BUILDERS)) {
      const doc = build(ctx(rows, { fy: 2026, year: 2026, half: { year: 2026, half: 2 } }));
      const pdf = await renderPdf(doc);
      expect(Buffer.from(pdf.slice(0, 5)).toString(), key).toBe("%PDF-");
      const xlsx = await renderXlsx(doc);
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(xlsx as unknown as ArrayBuffer);
      expect(wb.worksheets.length, key).toBe(1);
      // an official form starts with its form number; the others with the company letterhead
      if (doc.official) expect(String(wb.worksheets[0].getCell("A1").value), key).toMatch(/^form/i);
      else expect(String(wb.worksheets[0].getCell("A1").value), key).toBe("Test Manpower Services");
    }
  });

  it("Excel keeps numbers as numbers", async () => {
    const xlsx = await renderXlsx(wageRegister(ctx(rows)));
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(xlsx as unknown as ArrayBuffer);
    const ws = wb.worksheets[0];
    let found = false;
    ws.eachRow((r) => r.eachCell((c) => { if (c.value === 13087) found = true; }));
    expect(found).toBe(true);
  });

  it("a long register spans pages with the header repeated", async () => {
    const many = Array.from({ length: 300 }, (_, i) => row({ code: `E${i}`, name: `Worker ${i}` }));
    const pdf = await renderPdf(wageRegister(ctx(many)));
    const loaded = await PDFDocument.load(pdf);
    expect(loaded.getPageCount()).toBeGreaterThan(5);
  });

  it("letterhead shows PAN, GSTIN, PF, ESI, PT and LWF numbers", () => {
    expect(lh.ids.map((x) => x[0])).toEqual(["PAN", "GSTIN", "EPF code", "ESIC code", "PT reg.", "LWF reg."]);
  });

  it("person documents render", async () => {
    const r = rows[0];
    for (const [key, build] of Object.entries(PERSON_BUILDERS)) {
      const doc = build({ lh, forms: staticResolver, emp: r.emp, placements: [{ pl: r.pl, site: r.site, client: r.client }], exit: { date: "2026-11-30", reason: "Resigned" } });
      expect((await renderPdf(doc)).length, key).toBeGreaterThan(500);
    }
  });

  it("plain workbooks keep ID numbers as text", async () => {
    const buf = await plainXlsx([{ name: "ESI", headers: ["IP Number", "Wages"], rows: [["1234567890", 15000]], textCols: [0] }]);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf as unknown as ArrayBuffer);
    expect(wb.worksheets[0].getCell("A2").value).toBe("1234567890");
    expect(wb.worksheets[0].getCell("B2").value).toBe(15000);
  });

  it("helpers", () => {
    expect(fmtCell(1234567.5, { label: "x", num: true })).toBe("12,34,567.50");
    expect(fmtCell(7)).toBe("7");
    expect(winAnsi("Rs ₹ 100 – ok")).not.toContain("₹");
    expect(rangeFor("half", "2026-2")).toMatchObject({ from: "2026-07", to: "2026-12" });
    expect(rangeFor("half", "2026-1", true)).toMatchObject({ from: "2026-04", to: "2026-09" });
    expect(rangeFor("half", "2026-2", true)).toMatchObject({ from: "2026-10", to: "2027-03" });
    expect(rangeFor("fy", "2026")).toMatchObject({ from: "2026-04", to: "2027-03" });
    expect(rangeFor("year", "x")).toBeNull();
  });
});
