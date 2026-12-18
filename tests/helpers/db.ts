/** A fresh database with the v19 test pack loaded and December 2026 payroll run (for integration tests). */
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import * as schema from "@/lib/db/schema";
import type { DB } from "@/lib/db";
import { getResource } from "@/lib/resources";
import { importAttendance, openMonth, runPayroll, approveAttendance } from "@/lib/services/monthly";
import { importCsv } from "@/lib/services/records";
import { createCompany } from "@/lib/tenant-setup";
import { readText } from "./fixtures";

export const testUrl = process.env.TEST_DATABASE_URL;

export async function freshDb() {
  const client = postgres(testUrl!, { max: 4, onnotice: () => {} });
  await client.unsafe("drop schema if exists public cascade; drop schema if exists drizzle cascade; create schema public;");
  const db = drizzle(client, { schema }) as unknown as DB;
  await migrate(db, { migrationsFolder: "./drizzle" });
  return { client, db };
}

export async function loadPack(db: DB, tenantId: number) {
  const files: [string, string][] = [
    ["clients", "01_Clients.csv"], ["sites", "02_Sites.csv"], ["minimum-wages", "03_Minimum_Wages.csv"], ["pay-components", "04_Pay_Components_new.csv"],
    ["salary-templates", "05_Salary_Templates.csv"], ["template-components", "06_Template_Lines.csv"], ["holidays", "07_Holidays.csv"],
    ["employees", "09_Employees.csv"], ["placements", "10_Placements.csv"],
  ];
  for (const [key, file] of files) {
    const r = await importCsv(db, tenantId, getResource(key)!, readText(file));
    if (r.errors.length) throw new Error(`${file}: ${JSON.stringify(r.errors.slice(0, 3))}`);
  }
}

/** Company with the v19 pack, December 2026 opened, attendance uploaded and payroll run for all six sites. */
export async function decemberCompany(db: DB, name = "Sunrise Facility Services Pvt Ltd", email = "owner@sunrise.example") {
  const { tenant } = await createCompany(db, { companyName: name, ownerName: "Test Owner", ownerEmail: email, passwordHash: "x" });
  await loadPack(db, tenant.id);
  await openMonth(db, tenant.id, 2026, 12);
  const att = await importAttendance(db, tenant.id, 1, "dec.csv", readText("11_Attendance_Dec2026_all_sites.csv"));
  if (att.errors.length) throw new Error(JSON.stringify(att.errors));
  const pers = await db.select().from(schema.periods).where(eq(schema.periods.tenantId, tenant.id));
  for (const p of pers) await approveAttendance(db, tenant.id, p.id, "HR").then(() => runPayroll(db, tenant.id, p.id));
  return tenant.id;
}

export async function periodFor(db: DB, tenantId: number, siteCode: string) {
  const [row] = await db.select({ p: schema.periods, s: schema.sites }).from(schema.periods).innerJoin(schema.sites, eq(schema.sites.id, schema.periods.siteId))
    .where(and(eq(schema.periods.tenantId, tenantId), eq(schema.sites.siteCode, siteCode)));
  if (!row) throw new Error(`no period for ${siteCode}`);
  return row;
}
