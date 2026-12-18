/**
 * Creates a demo company filled with the v19 test pack (Sunrise Facility Services, 24 workers, 6 states)
 * and runs December 2026 payroll, so a new install can be shown end to end.
 *   node dist-scripts/seed-demo.cjs owner@demo.example 'a-strong-password' [data-folder]
 */
import fs from "node:fs";
import path from "node:path";
import Papa from "papaparse";
import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { closeDb, getDb } from "../src/lib/db";
import * as s from "../src/lib/db/schema";
import { getResource } from "../src/lib/resources";
import { importAttendance, openMonth, runPayroll, approveAttendance } from "../src/lib/services/monthly";
import { importCsv } from "../src/lib/services/records";
import { createCompany } from "../src/lib/tenant-setup";

async function main() {
  const [email, password, dirArg] = process.argv.slice(2);
  if (!email || !password) {
    console.error("Usage: seed-demo <owner-email> <password> [data-folder]");
    process.exit(1);
  }
  const dir = dirArg ?? path.resolve(process.cwd(), "tests/fixtures");
  const read = (f: string) => fs.readFileSync(path.join(dir, f), "utf8");
  const csv = (f: string) => Papa.parse<Record<string, string>>(read(f), { header: true, skipEmptyLines: true }).data;
  const db = getDb();
  const { tenant, user } = await createCompany(db, {
    companyName: "Sunrise Facility Services Pvt Ltd (demo)", ownerName: "Demo Owner", ownerEmail: email, passwordHash: await bcrypt.hash(password, 12),
  });
  const t = tenant.id;
  // demo login: no first-sign-in email code
  await db.update(s.users).set({ emailVerifiedAt: new Date() }).where(eq(s.users.id, user.id));
  const co = csv("00_Company_Profile.csv")[0];
  await db.update(s.companyProfile).set({
    companyAddress: co.Company_Address, authorisedSignatory: co.Authorised_Signatory, signatoryDesignation: co.Signatory_Designation, contactNo: co.Contact_No,
    hrEmail: co.HR_Email, panNo: co.PAN_No, gstin: co.GSTIN, pfCode: co.PF_Code, esiCode: co.ESI_Code, contractorLicenceNo: co.Contractor_Licence_No,
    licenceValidTill: "2027-03-31", ptRegistration: co.PT_Registration_TN, lwfRegistration: co.LWF_Registration,
  }).where(eq(s.companyProfile.tenantId, t));
  for (const [key, file] of [["clients", "01_Clients.csv"], ["sites", "02_Sites.csv"], ["minimum-wages", "03_Minimum_Wages.csv"], ["pay-components", "04_Pay_Components_new.csv"],
    ["salary-templates", "05_Salary_Templates.csv"], ["template-components", "06_Template_Lines.csv"], ["holidays", "07_Holidays.csv"], ["employees", "09_Employees.csv"], ["placements", "10_Placements.csv"]]) {
    const r = await importCsv(db, t, getResource(key)!, read(file));
    console.log(`${file}: ${r.inserted} added, ${r.updated} updated, ${r.errors.length} errors`);
  }
  await openMonth(db, t, 2026, 12);
  const att = await importAttendance(db, t, user.id, "11_Attendance_Dec2026_all_sites.csv", read("11_Attendance_Dec2026_all_sites.csv"));
  console.log(`Attendance: ${att.saved} rows`);
  const pl = await db.select({ id: s.placements.id, code: s.employees.employeeCode, siteId: s.placements.siteId }).from(s.placements)
    .innerJoin(s.employees, eq(s.employees.id, s.placements.employeeId)).where(eq(s.placements.tenantId, t));
  const comps = await db.select().from(s.payComponents).where(eq(s.payComponents.tenantId, t));
  const pers = await db.select().from(s.periods).where(eq(s.periods.tenantId, t));
  for (const m of csv("17_Manual_Monthly_Inputs_Dec2026.csv")) {
    const p = pl.find((x) => m.Worker.includes(`(${x.code})`))!;
    await db.insert(s.monthlyInputs).values({ tenantId: t, placementId: p.id, periodId: pers.find((x) => x.siteId === p.siteId)!.id, componentId: comps.find((c) => c.name === m["Pay Component"])!.id, amount: Number(m.Amount), remarks: m.Remarks });
  }
  const p3 = pl.find((x) => x.code === "FT-E003")!;
  await db.insert(s.advances).values({ tenantId: t, placementId: p3.id, kind: "Salary Advance", entryDate: "2026-12-05", reason: "Festival advance", totalAmount: 3000, installment: 1000, balance: 3000 });
  for (const p of pers) await approveAttendance(db, t, p.id, "HR").then(() => runPayroll(db, t, p.id));
  console.log(`Demo company #${t} ready. Sign in as ${email}.`);
  await closeDb();
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
