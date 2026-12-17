/**
 * Fills every other table of a local database with sample rows, on top of the demo company made by seed-demo.
 * For trying the app on a laptop only: never run it against a real company's database.
 *   npm run db:seed-demo -- owner@demo.example 'Demo@Pass2026' sample-data
 *   npx tsx --env-file-if-exists=.env scripts/seed-full.ts owner@demo.example [data-folder]
 *
 * Adds: Developer Admin, Head office HR, Viewer, Division Manager, Site HR and employee portal logins (all with
 * DEMO_PASSWORD below), two divisions, November 2026 payroll (approved and locked), leave balances, an exit, a salary
 * revision, joinings, accidents, maternity, 30 more workers, a Quick Generate batch, the acts library,
 * generated documents, guide tasks, checklists, bugs, chat, notices, a payment, a logo and a second company.
 * Safe to run again: each step that adds rows first checks whether its rows are already there and skips if so.
 */
import fs from "node:fs";
import path from "node:path";
import bcrypt from "bcryptjs";
import { and, eq, sql } from "drizzle-orm";
import { closeDb, getDb } from "../src/lib/db";
import * as s from "../src/lib/db/schema";
import { getResource } from "../src/lib/resources";
import { createBug, replyBug, updateBug } from "../src/lib/services/bugs";
import { sendChat } from "../src/lib/services/chat";
import { createJoining, updateChecklist, completeJoining } from "../src/lib/services/joining";
import { saveLogo } from "../src/lib/services/logo";
import { importAttendance, openMonth, postLeave, runPayroll, setPeriodStatus } from "../src/lib/services/monthly";
import { sendNotice } from "../src/lib/services/notify";
import { recordExit, reviseSalary } from "../src/lib/services/people";
import { recordPayment } from "../src/lib/services/platform";
import { createQuickBatch, markBatchEvent } from "../src/lib/services/quick";
import { importCsv } from "../src/lib/services/records";
import { centralOffers, chooseCentralAct, ensureCompanyActs, ensureLibrary, logGenerated } from "../src/lib/services/statutory";
import { markTask } from "../src/lib/services/tasks";
import { saveDivision } from "../src/lib/services/users";
import { createCompany } from "../src/lib/tenant-setup";

/** Test password for every sample login this script makes. Local demo data only. */
export const DEMO_PASSWORD = "Demo@Pass2026";

// 1x1 PNG, used as the sample letterhead logo
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");

const done: string[] = [];
const skipped: string[] = [];
const failed: string[] = [];
/** Runs one step; `already` returns true when the step's rows exist from an earlier run, and the step is skipped. */
async function step(name: string, work: () => Promise<unknown>, already?: () => Promise<boolean>) {
  try {
    if (already && (await already())) {
      skipped.push(name);
      console.log(`skip  ${name} (already there)`);
      return;
    }
    await work();
    done.push(name);
    console.log(`ok    ${name}`);
  } catch (e) {
    failed.push(`${name}: ${(e as Error).message}`);
    console.log(`FAIL  ${name}: ${(e as Error).message}`);
  }
}

async function main() {
  const [ownerEmail, dirArg] = process.argv.slice(2);
  if (!ownerEmail) {
    console.error("Usage: seed-full <owner-email-of-demo-company> [data-folder]");
    process.exit(1);
  }
  const dir = dirArg ?? path.resolve(process.cwd(), "sample-data");
  const read = (f: string) => fs.readFileSync(path.join(dir, f), "utf8");
  const db = getDb();
  const hash = await bcrypt.hash(DEMO_PASSWORD, 12);

  const [owner] = await db.select().from(s.users).where(sql`lower(${s.users.email}) = ${ownerEmail.toLowerCase()}`);
  if (!owner?.tenantId) throw new Error(`No company owner ${ownerEmail}. Run db:seed-demo first.`);
  const t = owner.tenantId;
  const who = { id: owner.id, name: owner.name, tenantId: t };
  /** True when the query returns a row. */
  const has = async (q: ReturnType<typeof sql>) => (await db.execute(q)).length > 0;

  const siteRows = await db.select().from(s.sites).where(eq(s.sites.tenantId, t));
  const siteBy = (state: string) => siteRows.find((x) => x.stateName === state)!;
  const placementOf = async (code: string) => {
    const [r] = await db.select({ id: s.placements.id, siteId: s.placements.siteId, gender: s.employees.gender }).from(s.placements)
      .innerJoin(s.employees, eq(s.employees.id, s.placements.employeeId)).where(and(eq(s.placements.tenantId, t), eq(s.employees.employeeCode, code)));
    return r;
  };

  // ------------------------------------------------ plan, logo, logins and divisions
  await step("Enterprise plan, licence paid till Mar 2028", async () => {
    await db.update(s.tenants).set({ planCode: "enterprise", status: "active", validTill: sql`greatest(coalesce(${s.tenants.validTill}, '2028-03-31'), '2028-03-31')`, contactEmail: ownerEmail, contactPhone: "9800000000" }).where(eq(s.tenants.id, t));
  });
  await step("Letterhead logo", () => saveLogo(db, t, new Uint8Array(PNG)),
    () => has(sql`select 1 from company_logos where tenant_id = ${t}`));

  let devId = 0;
  await step("Developer Admin login", async () => {
    const [ex] = await db.select().from(s.users).where(sql`lower(${s.users.email}) = 'devadmin@demo.example'`);
    devId = ex?.id ?? (await db.insert(s.users).values({ email: "devadmin@demo.example", name: "Developer Admin (demo)", passwordHash: hash, role: "superadmin", tenantId: null, emailVerifiedAt: new Date() }).returning())[0].id;
  });

  const divisionIds: Record<string, number> = {};
  await step("Divisions South and West", async () => {
    const south = siteRows.filter((x) => ["Tamil Nadu", "Karnataka", "Kerala", "Andhra Pradesh", "Telangana"].includes(x.stateName)).map((x) => x.id);
    const west = siteRows.filter((x) => x.stateName === "Maharashtra").map((x) => x.id);
    for (const [name, ids] of [["South", south], ["West", west]] as const) {
      let [d] = await db.select().from(s.divisions).where(and(eq(s.divisions.tenantId, t), eq(s.divisions.name, name)));
      if (!d) {
        await saveDivision(db, t, { name, siteIds: [...ids] });
        [d] = await db.select().from(s.divisions).where(and(eq(s.divisions.tenantId, t), eq(s.divisions.name, name)));
      }
      divisionIds[name] = d.id;
    }
  });

  const logins = [
    { email: "hr@demo.example", name: "Head Office HR (demo)", role: "hr" },
    { email: "viewer@demo.example", name: "Auditor Viewer (demo)", role: "viewer" },
    { email: "south.manager@demo.example", name: "South Division Manager (demo)", role: "division", division: "South" },
    { email: "tn.sitehr@demo.example", name: "Chennai Site HR (demo)", role: "sitehr", states: ["Tamil Nadu"] },
    { email: "mh.sitehr@demo.example", name: "Pune Site HR (demo)", role: "sitehr", states: ["Maharashtra"] },
  ];
  await step("Company logins: HR, viewer, division manager, 2 site HRs", async () => {
    for (const l of logins) {
      const [ex] = await db.select().from(s.users).where(sql`lower(${s.users.email}) = ${l.email}`);
      if (ex) continue;
      const [u] = await db.insert(s.users).values({
        tenantId: t, email: l.email, name: l.name, role: l.role, passwordHash: hash, emailVerifiedAt: new Date(),
        divisionId: l.division ? divisionIds[l.division] : null,
      }).returning();
      for (const st of l.states ?? []) await db.insert(s.userSites).values({ tenantId: t, userId: u.id, siteId: siteBy(st).id });
    }
  });

  await step("Employee portal login for FT-E003 (worker.e003@demo.example)", async () => {
    const [e] = await db.select().from(s.employees).where(and(eq(s.employees.tenantId, t), eq(s.employees.employeeCode, "FT-E003")));
    await db.insert(s.users).values({ tenantId: t, email: "worker.e003@demo.example", name: e.name, role: "employee", employeeId: e.id, passwordHash: hash, emailVerifiedAt: new Date() });
  }, () => has(sql`select 1 from users where lower(email) = 'worker.e003@demo.example'`));

  // ------------------------------------------------ November 2026: attendance, payroll, approve, lock
  let novIds: number[] = [];
  await step("November 2026 attendance and payroll, approved and locked", async () => {
    await openMonth(db, t, 2026, 11);
    const r = await importAttendance(db, t, owner.id, "19_Attendance_Nov2026_all_sites.csv", read("19_Attendance_Nov2026_all_sites.csv"));
    console.log(`      November attendance: ${r.saved} rows`);
    const nov = await db.select().from(s.periods).where(and(eq(s.periods.tenantId, t), eq(s.periods.year, 2026), eq(s.periods.month, 11)));
    novIds = nov.map((p) => p.id);
    for (const p of nov) {
      await runPayroll(db, t, p.id);
      await setPeriodStatus(db, t, p.id, "approve", owner.name);
      await setPeriodStatus(db, t, p.id, "lock", owner.name);
    }
  }, () => has(sql`select 1 from periods where tenant_id = ${t} and year = 2026 and month = 11`));
  novIds = (await db.select({ id: s.periods.id }).from(s.periods).where(and(eq(s.periods.tenantId, t), eq(s.periods.year, 2026), eq(s.periods.month, 11)))).map((p) => p.id);
  await step("December 2026: Tamil Nadu approved", async () => {
    const [dec] = await db.select().from(s.periods).where(and(eq(s.periods.tenantId, t), eq(s.periods.year, 2026), eq(s.periods.month, 12), eq(s.periods.siteId, siteBy("Tamil Nadu").id)));
    if (dec?.status === "Payroll Processed") await setPeriodStatus(db, t, dec.id, "approve", owner.name);
  });

  // ------------------------------------------------ people
  await step("Leave balances 2026", async () => {
    const emps = await db.select({ id: s.employees.id }).from(s.employees).where(eq(s.employees.tenantId, t));
    await postLeave(db, t, 2026, emps.map((e) => e.id));
  });
  await step("Salary revision for FT-E001 from Jan 2027", async () => {
    const p = await placementOf("FT-E001");
    await reviseSalary(db, t, { placementId: p.id, effectiveFrom: "2027-01-01", reason: "Annual increment", remarks: "Sample revision", basic: 12800, da: 3700, hra: 800, conveyance: 800, special: 600, dailyRate: 0 });
  }, () => has(sql`select 1 from salary_revisions where tenant_id = ${t} and effective_from = '2027-01-01' and reason = 'Annual increment'`));
  await step("Exit of FT-E010 on 31 Dec 2026 (full and final)", async () => {
    const p = await placementOf("FT-E010");
    await recordExit(db, t, { placementId: p.id, exitDate: "2026-12-31", exitReason: "Resigned", noticeDaysShort: 0, remarks: "Moved to home town" });
  }, () => has(sql`select 1 from exits x join placements p on p.id = x.placement_id join employees e on e.id = p.employee_id where x.tenant_id = ${t} and e.employee_code = 'FT-E010'`));
  await step("30 more workers (T05_Employees_import_30.csv)", async () => {
    const r = await importCsv(db, t, getResource("employees")!, read("T05_Employees_import_30.csv"));
    console.log(`      ${r.inserted} added, ${r.errors.length} errors`);
  });
  await step("Joinings: one completed, one with documents pending", async () => {
    const base = { gender: "Male", dateOfBirth: "1996-05-10", wageType: "Monthly", skill: "Unskilled", zone: "All Zones", maritalStatus: "Married", nomineeRelation: "Spouse", noticeDays: "30" };
    const a = await createJoining(db, t, { ...base, employeeCode: "FT-E101", name: "Karthik Raja", fatherSpouseName: "Raja M", contactNo: "9800001101", siteId: siteBy("Tamil Nadu").siteCode, designation: "Security Guard", dateOfJoining: "2026-12-01", basic: "12500", da: "3500", hra: "750", nominee: "Priya K" });
    await updateChecklist(db, t, a.joining.id, ["aadhaar", "bank", "photo", "age", "epf11", "nomination", "appointment", "card"]);
    await completeJoining(db, t, a.joining.id);
    const b = await createJoining(db, t, { ...base, gender: "Female", employeeCode: "FT-E102", name: "Meena Devi", fatherSpouseName: "Suresh D", contactNo: "9800001102", siteId: siteBy("Karnataka").siteCode, designation: "Housekeeper", dateOfJoining: "2026-12-10", basic: "12000", da: "3300", hra: "700", nominee: "Suresh D" });
    await updateChecklist(db, t, b.joining.id, ["aadhaar", "photo"]);
  }, () => has(sql`select 1 from employees where tenant_id = ${t} and employee_code in ('FT-E101', 'FT-E102')`));
  await step("Accident report and maternity record", async () => {
    const guard = await placementOf("FT-E003");
    await db.insert(s.accidentReports).values({ tenantId: t, placementId: guard.id, accidentDate: "2026-12-12", accidentTime: "14:30", place: "Gate 2 parking", activity: "Checking a vehicle", cause: "Slipped on wet floor", injury: "Sprained left ankle", witnesses: "Site supervisor", shiftDepartment: "General shift / Security", reportedToEsicOn: "2026-12-13", remarks: "Two days rest" });
    const her = await placementOf("FT-E002");
    await db.insert(s.maternityRecords).values({ tenantId: t, placementId: her.id, noticeDate: "2026-09-01", proofOfPregnancyDate: "2026-08-20", leaveFrom: "2026-10-01", leaveTo: "2027-03-17", eventType: "Delivery", eventDate: "2026-10-20", proofOfEventDate: "2026-10-22", advancePaidOn: "2026-10-05", advanceAmount: 18000, nominee: "Husband", remarks: "Covered by ESI" });
  }, () => has(sql`select 1 from accident_reports where tenant_id = ${t} union all select 1 from maternity_records where tenant_id = ${t}`));

  // ------------------------------------------------ guide, checklists, documents, quick generate
  await step("Guide tasks and register checklists for November", async () => {
    for (const k of ["bank-file", "registers", "pf-ecr", "esi-file", "pt-paid", "owner-signoff"]) await markTask(db, t, 2026, 11, k, owner.name, "Done (sample)");
    await markTask(db, t, 2026, 12, "bank-file", owner.name, "Tamil Nadu paid");
    for (const id of novIds) for (const doc of ["wage-register", "wage-slips", "muster-roll", "employment-register"]) {
      await db.insert(s.checklistItems).values({ tenantId: t, periodId: id, docCode: doc, status: "Done", completedOn: "2026-12-08" }).onConflictDoNothing();
    }
  });
  await step("Acts library: company acts added, one declined", async () => {
    await ensureLibrary(db);
    await ensureCompanyActs(db, t);
    const { offered } = await centralOffers(db, t);
    for (const [i, o] of offered.entries()) await chooseCentralAct(db, t, o.act.id, i === offered.length - 1 && i > 0 ? "declined" : "added", owner.id);
  });
  await step("Generated documents history", async () => {
    for (const [docKey, title, formNo, format] of [["wage-register", "Register of wages", "Form XVII", "pdf"], ["wage-slips", "Wage slips", "Form XIX", "pdf"], ["muster-roll", "Muster roll (day-wise)", "Form XVI", "xlsx"]] as const) {
      await logGenerated(db, who, { docKey, title, formNo, format, periodIds: novIds, query: { periods: novIds.join(",") } });
    }
  }, () => has(sql`select 1 from generated_docs where tenant_id = ${t}`));
  await step("Quick Generate batch (Q01 sample)", async () => {
    const b = await createQuickBatch(db, t, { userId: owner.id, name: "November quick pack (sample)", fileName: "Q01_Quick_Generate_sample.csv", bytes: new Uint8Array(fs.readFileSync(path.join(dir, "Q01_Quick_Generate_sample.csv"))) });
    console.log(`      ${b.ok} rows ready, ${b.errors.length} errors`);
    for (const k of ["template", "upload", "review"]) await markBatchEvent(db, t, b.batch.id, k);
  }, () => has(sql`select 1 from quick_batches where tenant_id = ${t} and name = 'November quick pack (sample)'`));

  // ------------------------------------------------ support: bugs, chat, notices, payments
  await step("Bug reports with replies", async () => {
    const b1 = await createBug(db, t, owner.id, { screen: "Monthly run", steps: "Upload November attendance for Kerala in the old 12-column format", expected: "File accepted", actual: "Remarks column shown empty", priority: "Medium", testCaseId: "TC-ATT-013" });
    const b2 = await createBug(db, t, owner.id, { screen: "Reports > Wage slips", steps: "Download wage slips PDF for all sites", expected: "One PDF", actual: "Takes over 20 seconds for 6 sites", priority: "Low" });
    await createBug(db, t, owner.id, { screen: "Exits", steps: "Record exit for a worker with an advance", actual: "Advance balance not shown in the preview", priority: "High" });
    if (devId) {
      await replyBug(db, b1.id, "developer", devId, "Thanks, we can see it. Fix is in the next build.", null);
      await replyBug(db, b1.id, "company", owner.id, "Great, please let us know.", t);
      await updateBug(db, b1.id, { status: "Fixed", fixedInBuild: "1.0.1", developerNotes: "Old format mapped remarks to column 12." });
      await updateBug(db, b2.id, { status: "In Progress" });
    }
  }, () => has(sql`select 1 from bug_reports where tenant_id = ${t}`));
  await step("Chat with the Developer Admin", async () => {
    await sendChat(db, t, "company", owner.id, "Hello, can we add a second bank layout for HDFC?");
    if (devId) await sendChat(db, t, "developer", devId, "Yes. Settings > Bank layouts > Add. Send us a sample file if you need help.");
    await sendChat(db, t, "company", owner.id, "Done, thank you!");
  }, () => has(sql`select 1 from chat_messages where tenant_id = ${t}`));
  await step("Developer notice to every company", async () => {
    if (devId) await sendNotice(db, devId, "Planned maintenance on 20 Dec 2026", "ComplyHub will be unavailable from 11 pm to 1 am IST on 20 December for an upgrade.");
  }, () => has(sql`select 1 from developer_notices where title = 'Planned maintenance on 20 Dec 2026'`));
  await step("Licence payment", () => recordPayment(db, t, { amount: 29999, reference: "UTR-DEMO-0001", by: devId || undefined }),
    () => has(sql`select 1 from payments where tenant_id = ${t} and reference = 'UTR-DEMO-0001'`));
  await step("Audit log entries", async () => {
    await db.insert(s.auditLog).values([
      { tenantId: t, userId: owner.id, action: "login", detail: "Signed in (sample)" },
      { tenantId: t, userId: owner.id, action: "approve", entity: "period", entityId: novIds[0], detail: "Approved November 2026 (sample)" },
      { tenantId: t, userId: owner.id, action: "update", entity: "company_profile", detail: "Changed HR email (sample)" },
    ]);
  }, () => has(sql`select 1 from audit_log where tenant_id = ${t} and detail like '%(sample)'`));

  // ------------------------------------------------ a second, smaller company on trial
  await step("Second company: Greenfield Security Services (trial)", async () => {
    const [ex] = await db.select().from(s.users).where(sql`lower(${s.users.email}) = 'owner2@demo.example'`);
    if (ex) return;
    const { tenant: t2, user: u2 } = await createCompany(db, { companyName: "Greenfield Security Services (demo)", ownerName: "Greenfield Owner", ownerEmail: "owner2@demo.example", passwordHash: hash, planCode: "professional" });
    await db.update(s.users).set({ emailVerifiedAt: new Date() }).where(eq(s.users.id, u2.id));
    await importCsv(db, t2.id, getResource("clients")!, read("01_Clients.csv"));
    await sendChat(db, t2.id, "company", u2.id, "Hi, how do we import our employees?");
    await createBug(db, t2.id, u2.id, { screen: "Setup", steps: "Open setup wizard on a phone", actual: "Buttons overlap", priority: "Low" });
  });

  console.log(`\n${done.length} steps done, ${skipped.length} skipped (already there), ${failed.length} failed.`);
  for (const f of failed) console.log(`  - ${f}`);
  await closeDb();
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
