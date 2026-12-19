/** The compliance expert's document formats (December 2026): headings, column numbers, boxes and notes as prescribed, and Form XXIX from real advances. */
import ExcelJS from "exceljs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import type postgres from "postgres";
import * as schema from "@/lib/db/schema";
import type { DB } from "@/lib/db";
import { buildDocument, PACK_DOCS } from "@/lib/registers/load";
import { headRows, type DocModel } from "@/lib/registers/model";
import { renderPdf } from "@/lib/registers/render-pdf";
import { renderXlsx } from "@/lib/registers/render-xlsx";
import { esiFile } from "@/lib/services/outputs";
import { decemberCompany, freshDb, periodFor, testUrl } from "./helpers/db";

it("grouped headings: a column outside a group spans both rows", () => {
  const h = headRows({ columns: ["A", "B", "C", "D"].map((label) => ({ label })), groups: [{ label: "G", from: 1, to: 2 }], rows: [] });
  expect(h.top.map((x) => [x.label, x.span, x.down])).toEqual([["A", 1, true], ["G", 2, false], ["D", 1, true]]);
  expect(h.sub.map((x) => x.label)).toEqual(["B", "C"]);
});

const d = testUrl ? describe : describe.skip;
d("expert formats on Postgres", () => {
  let client: postgres.Sql, db: DB, t: number;
  let tn: Awaited<ReturnType<typeof periodFor>>;
  beforeAll(async () => { ({ client, db } = await freshDb()); t = await decemberCompany(db); tn = await periodFor(db, t, "FT-TN-01"); }, 120_000);
  afterAll(async () => { await client?.end(); });
  const make = async (doc: string, o: Record<string, string> = {}): Promise<DocModel> => {
    const r = await buildDocument(db, t, { doc, ...(Object.keys(o).length ? o : { periods: String(tn.p.id) }) });
    if ("error" in r) throw new Error(`${doc}: ${r.error}`);
    return r.model;
  };

  it("every form is official: no letterhead, numbered where the form is, and draws as PDF and Excel", async () => {
    const widths: Record<string, number> = { "deductions-register": 20, "esi-form-11": 18, "maternity-form-a": 27, "er-form-d": 10, "bonus-form-c-month": 16 };
    for (const [key, n] of Object.entries(widths)) {
      const m = await make(key), s = m.sections[0];
      expect(m.official, key).toBe(true);
      expect(s.table!.columns, key).toHaveLength(n);
      if (s.table!.numbers) expect(s.table!.numbers, key).toHaveLength(n);
      for (const r of s.table!.rows) expect(r, key).toHaveLength(n);
      expect(s.boxes!.flat().join(" "), key).toContain("M/s ");
      expect((await renderPdf(m)).length, key).toBeGreaterThan(1500);
      const wb = new ExcelJS.Workbook(); await wb.xlsx.load((await renderXlsx(m)) as unknown as ArrayBuffer);
      const text: string[] = []; wb.worksheets[0].eachRow((r) => r.eachCell((c) => { text.push(c.text); }));
      for (const c of s.table!.columns) expect(text, `${key}: ${c.label}`).toContain(c.label);
      for (const g of s.table!.groups ?? []) expect(text, `${key}: ${g.label}`).toContain(g.label);
    }
    expect((await make("bonus-form-c", { fy: "2026" })).sections[0].title).toBe("Bonus Paid to Employees for the accounting year ending on the 31-Mar-2027");
    expect(PACK_DOCS).not.toContain("bonus-form-c-month");
  });

  it("Form XXIX: every worker, with advances, damages and fines in their own columns and notes when there are none", async () => {
    const recs = await db.select().from(schema.payrollRecords).where(eq(schema.payrollRecords.periodId, tn.p.id));
    const ids = new Set((await make("deductions-register")).sections[0].table!.rows.map((r) => r[1]).filter(Boolean));
    expect(ids.size).toBe(recs.length);
    const [p] = await db.select().from(schema.placements).where(and(eq(schema.placements.siteId, tn.s.id), eq(schema.placements.status, "Active"))).limit(1);
    const [e] = await db.select().from(schema.employees).where(eq(schema.employees.id, p.employeeId));
    const [a] = await db.insert(schema.advances).values({ tenantId: t, placementId: p.id, kind: "Fine", entryDate: "2026-12-04", reason: "Sleeping on duty", totalAmount: 200, installment: 100, showCauseGiven: true, showCauseDate: "2026-12-03" }).returning();
    const line = async () => (await make("deductions-register")).sections[0].table!.rows.filter((r) => r.includes("Sleeping on duty"))[0];
    expect((await line()).slice(14, 18)).toEqual(["Sleeping on duty", "03-Dec-2026", 200, ""]);
    await db.insert(schema.advanceRecoveries).values({ tenantId: t, advanceId: a.id, periodId: tn.p.id, amount: 200 });
    expect((await line())[17]).toBe("31-Dec-2026");
    const notes = (await make("deductions-register")).sections[0].paragraphs?.join(" ") ?? "";
    expect(notes).not.toMatch(/No fines/);
    expect(notes).toMatch(/damage or loss for the month of December 2026/);
    expect(e.employeeCode).toBeTruthy();
  });

  it("Form 11 says there was no accident, and lists one with its notice", async () => {
    expect((await make("esi-form-11")).sections[0].table).toMatchObject({ rows: [], empty: "No Accident Month of December 2026" });
    const [p] = await db.select().from(schema.placements).where(eq(schema.placements.siteId, tn.s.id)).limit(1);
    await db.insert(schema.accidentReports).values({ tenantId: t, placementId: p.id, accidentDate: "2026-12-08", accidentTime: "14:10", place: "Gate 2", cause: "Wet floor", injury: "Sprain", noticeDate: "2026-12-09", noticeTime: "09:00", noticeBy: "Ravi, Guard", enteredBy: "Site HR" });
    const r = (await make("esi-form-11")).sections[0].table!.rows[0];
    expect([r[1], r[2], r[8], r[9], r[10], r[11], r[12], r[14], r[15]]).toEqual(["09-Dec-2026", "09:00", "Wet floor", "Sprain", "08-Dec-2026", "14:10", "Gate 2", "Ravi, Guard", "Site HR"]);
  });

  it("Form A notes a site with only men, and never when a gender is missing", async () => {
    const at = db.select({ id: schema.placements.employeeId }).from(schema.placements).where(eq(schema.placements.siteId, tn.s.id));
    const people = (await at).map((x) => x.id);
    for (const id of people) await db.update(schema.employees).set({ gender: "Male" }).where(eq(schema.employees.id, id));
    expect((await make("maternity-form-a")).sections[0].paragraphs).toEqual(["Note: Not Applicable (All are Male Employees)"]);
    await db.update(schema.employees).set({ gender: null }).where(eq(schema.employees.id, people[0]));
    expect((await make("maternity-form-a")).sections[0].paragraphs![0]).toMatch(/gender is missing for 1 worker /);
  });

  it("ESI file: one line per IP, whole days, and the reason and last working day for a worker who left", async () => {
    const all = await db.select({ id: schema.periods.id, siteId: schema.periods.siteId, year: schema.periods.year, month: schema.periods.month }).from(schema.periods).where(eq(schema.periods.tenantId, t));
    const dec = (await esiFile(db, t, [tn.p.id])).rows;
    expect(dec.length).toBeGreaterThan(0);
    for (const r of dec) expect([Number.isInteger(r[2]), r[4], r[5]]).toEqual([true, 0, ""]);
    // paid for part of a day, then out the month before
    const [rec] = await db.select({ r: schema.payrollRecords, no: schema.employees.esiNo }).from(schema.payrollRecords).innerJoin(schema.employees, eq(schema.employees.id, schema.payrollRecords.employeeId))
      .where(and(eq(schema.payrollRecords.periodId, tn.p.id), eq(schema.employees.esiNo, String(dec[0][0]))));
    await db.update(schema.payrollRecords).set({ paidDays: 20.5 }).where(eq(schema.payrollRecords.id, rec.r.id));
    expect((await esiFile(db, t, [tn.p.id])).rows[0][2]).toBe(21);
    const [jan] = await db.insert(schema.periods).values({ tenantId: t, siteId: tn.s.id, year: 2027, month: 1 }).returning();
    const others = await db.select().from(schema.payrollRecords).where(eq(schema.payrollRecords.periodId, tn.p.id));
    for (const o of others.filter((x) => x.id !== rec.r.id)) { const { id, ...v } = o; void id; await db.insert(schema.payrollRecords).values({ ...v, periodId: jan.id }); }
    await db.update(schema.placements).set({ dateOfExit: "2026-12-28" }).where(eq(schema.placements.id, rec.r.placementId));
    await db.insert(schema.exits).values({ tenantId: t, placementId: rec.r.placementId, exitDate: "2026-12-28", exitReason: "Retired", status: "Exited" });
    const line = (await esiFile(db, t, [jan.id])).rows.find((r) => r[0] === rec.no);
    expect(line?.slice(2)).toEqual([0, 0, 3, "28/12/2026"]);
    expect(all.length).toBeGreaterThan(0);
    await db.update(schema.placements).set({ dateOfExit: null }).where(eq(schema.placements.id, rec.r.placementId));
    await db.delete(schema.exits).where(eq(schema.exits.placementId, rec.r.placementId));
    await db.delete(schema.payrollRecords).where(eq(schema.payrollRecords.periodId, jan.id)); await db.delete(schema.periods).where(eq(schema.periods.id, jan.id));
  });

  it("the profession tax return and the employment form open from real data", async () => {
    const pt = await make("pt-return", { half: "2026-2" });
    expect(pt.sections[0]).toMatchObject({ formNo: "FORM 14" });
    expect(pt.sections[0].table!.rows.length).toBeGreaterThan(3);
    const [p] = await db.select().from(schema.placements).where(eq(schema.placements.siteId, tn.s.id)).limit(1);
    const form = await make("employment-form", { employee: String(p.employeeId) });
    expect((await renderPdf(form)).length).toBeGreaterThan(1500);
    expect(form.sections.flatMap((s) => s.table?.rows ?? []).find((r) => r[0] === "Aadhaar")![1]).toMatch(/^$|^XXXX/);
  });

  it("Forms XIV and XV carry the seven and the prescribed particulars", async () => {
    const [p] = await db.select().from(schema.placements).where(eq(schema.placements.siteId, tn.s.id)).limit(1);
    await db.update(schema.employees).set({ identificationMarks: "Mole on left hand" }).where(eq(schema.employees.id, p.employeeId));
    const card = await make("employment-card", { employee: String(p.employeeId) });
    expect(card.sections[0]).toMatchObject({ formNo: "FORM XIV", title: "Employment Card" });
    expect(card.sections[0].kv!.slice(4).map(([k]) => k[0])).toEqual(["1", "2", "3", "4", "5", "6", "7"]);
    const [x] = await db.insert(schema.exits).values({ tenantId: t, placementId: p.id, exitDate: "2026-12-31", exitReason: "Resigned", status: "Exited" }).returning();
    const cert = (await make("service-certificate", { exit: String(x.id) })).sections[0];
    expect(Object.fromEntries(cert.kv!)["Identification marks"]).toBe("Mole on left hand");
    expect(cert.table!.rows[0][2]).toBe("31-Dec-2026");
  });
});
