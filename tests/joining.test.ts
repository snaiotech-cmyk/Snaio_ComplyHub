/**
 * Joining workflow on Postgres: next Employee ID, one form for worker + placement, age and rate checks,
 * the document checklist, and the joining letters.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import type postgres from "postgres";
import * as schema from "@/lib/db/schema";
import type { DB } from "@/lib/db";
import { buildDocument } from "@/lib/registers/load";
import { checklistLeft, completeJoining, createJoining, getJoining, joiningFields, listJoinings, nextEmployeeCode, updateChecklist } from "@/lib/services/joining";
import { navBadges } from "@/lib/services/guide";
import { createCompany } from "@/lib/tenant-setup";
import { freshDb, loadPack, testUrl } from "./helpers/db";

const d = testUrl ? describe : describe.skip;

d("joining workflow on Postgres", () => {
  let client: ReturnType<typeof postgres>;
  let db: DB;
  let tenantId: number;
  let siteId: number;

  beforeAll(async () => {
    ({ client, db } = await freshDb());
    const { tenant } = await createCompany(db, { companyName: "Joining Test Pvt Ltd", ownerName: "Owner", ownerEmail: "owner@joining.example", passwordHash: "x" });
    tenantId = tenant.id;
    await loadPack(db, tenantId);
    const [s] = await db.select().from(schema.sites).where(and(eq(schema.sites.tenantId, tenantId), eq(schema.sites.stateName, "Tamil Nadu")));
    siteId = s.id;
  });
  afterAll(async () => { await client?.end(); });

  const base = (over: Record<string, string> = {}) => ({
    employeeCode: "", name: "Kavya S", gender: "Female", dateOfBirth: "1998-05-10", uan: "", aadhaar: "888800009999", pan: "ABCDE1234F",
    siteId: String(siteId), designation: "Security Guard", skill: "Unskilled", dateOfJoining: "2026-12-10",
    wageType: "Monthly", basic: "12000", da: "3500", hra: "750", nominee: "Suresh S", nomineeRelation: "Father", maritalStatus: "Single", ...over,
  });

  it("suggests the next Employee ID in the company's series", async () => {
    expect(await nextEmployeeCode(db, tenantId)).toMatch(/^FT-E\d{3}$/);
    const n = Number((await nextEmployeeCode(db, tenantId)).slice(4));
    const max = Math.max(...(await db.select({ c: schema.employees.employeeCode }).from(schema.employees).where(eq(schema.employees.tenantId, tenantId))).map((x) => Number(x.c.slice(4))));
    expect(n).toBe(max + 1);
  });

  it("form has worker, placement and nominee fields but no exit or status fields", () => {
    const names = joiningFields().map((f) => f.name);
    for (const n of ["employeeCode", "name", "siteId", "dateOfJoining", "basic", "nominee", "previousPf"]) expect(names).toContain(n);
    for (const n of ["employeeId", "dateOfExit", "status", "minWageCheck"]) expect(names).not.toContain(n);
  });

  it("refuses a worker under 18 and a placement without pay, and saves nothing", async () => {
    const code = await nextEmployeeCode(db, tenantId);
    await expect(createJoining(db, tenantId, base({ employeeCode: code, dateOfBirth: "2010-01-01" }))).rejects.toThrow(/under 18/);
    await expect(createJoining(db, tenantId, base({ employeeCode: code, basic: "", da: "" }))).rejects.toThrow(/Basic per month/);
    await expect(createJoining(db, tenantId, base({ employeeCode: code, wageType: "Daily", basic: "" }))).rejects.toThrow(/daily wage rate/);
    const found = await db.select().from(schema.employees).where(and(eq(schema.employees.tenantId, tenantId), eq(schema.employees.employeeCode, code)));
    expect(found).toHaveLength(0);
  });

  it("refuses a duplicate Employee ID and saves no joining", async () => {
    await expect(createJoining(db, tenantId, base({ employeeCode: "FT-E001" }))).rejects.toThrow();
    expect(await db.select().from(schema.joinings).where(eq(schema.joinings.tenantId, tenantId))).toHaveLength(0);
  });

  it("creates worker + placement + joining, tracks documents and completes", async () => {
    const code = await nextEmployeeCode(db, tenantId);
    const r = await createJoining(db, tenantId, base({ employeeCode: code, previousPf: "100900000123" }));
    expect(r.employee.employeeCode).toBe(code);
    expect(r.placement.employeeId).toBe(r.employee.id);
    expect(r.placement.status).toBe("Active");
    expect(typeof r.placement.minWageCheck).toBe("string");
    expect(r.joining.details).toMatchObject({ nominee: "Suresh S", previousPf: "100900000123" });
    expect(await nextEmployeeCode(db, tenantId)).not.toBe(code);

    expect((await navBadges(db, tenantId)).joining).toBe(1);
    const list = await listJoinings(db, tenantId);
    expect(list[0].code).toBe(code);

    await expect(completeJoining(db, tenantId, r.joining.id)).rejects.toThrow(/Still missing/);
    await updateChecklist(db, tenantId, r.joining.id, ["aadhaar", "pan", "govid", "bank", "photo", "age", "epf11", "nomination", "appointment"]);
    let j = await getJoining(db, tenantId, r.joining.id);
    expect(checklistLeft(j!.j.checklist).map((x) => x.key)).toEqual(["card"]);
    await updateChecklist(db, tenantId, r.joining.id, ["aadhaar", "pan", "govid", "bank", "photo", "age", "epf11", "nomination", "appointment", "card"]);
    await completeJoining(db, tenantId, r.joining.id);
    j = await getJoining(db, tenantId, r.joining.id);
    expect(j!.j.status).toBe("Completed");
    expect((await navBadges(db, tenantId)).joining).toBe(0);

    for (const doc of ["appointment-letter", "epf-form-11"]) {
      const out = await buildDocument(db, tenantId, { doc, joining: String(r.joining.id) });
      expect("model" in out ? out.model.title : out.error).toBeTruthy();
      expect(JSON.stringify("model" in out ? out.model : {})).toContain("Kavya S");
    }
  });

  it("does not show another company's joining", async () => {
    const [j] = await db.select().from(schema.joinings).where(eq(schema.joinings.tenantId, tenantId));
    expect(await getJoining(db, tenantId + 999, j.id)).toBeNull();
  });
});
