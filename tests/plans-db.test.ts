/**
 * Plans on Postgres: built-in plans seeded once, plan at sign-up, per-company switches,
 * limits that undo a whole import, custom plans, payments. Needs TEST_DATABASE_URL.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import type postgres from "postgres";
import * as schema from "@/lib/db/schema";
import type { DB } from "@/lib/db";
import { getResource } from "@/lib/resources";
import {
  assertFeature, assertLimit, deletePackage, deletePlan, ensurePackages, ensurePlans, getPlan, listPackages, listPlans, savePackage, savePlan, setTenantPlan,
  tenantAccess, usage, withinLimits,
} from "@/lib/services/plans";
import { addUser } from "@/lib/services/users";
import { recordPayment } from "@/lib/services/platform";
import { importCsv } from "@/lib/services/records";
import { createCompany } from "@/lib/tenant-setup";
import { readText } from "./helpers/fixtures";
import { freshDb, testUrl } from "./helpers/db";

const d = testUrl ? describe : describe.skip;

d("plans on Postgres", () => {
  let client: ReturnType<typeof postgres>;
  let db: DB;
  const company = async (name: string, planCode?: string, quantity?: number) =>
    (await createCompany(db, { companyName: name, ownerName: "Owner", ownerEmail: `${name.replace(/\W/g, "").toLowerCase()}@plans.example`, passwordHash: "x", planCode, quantity })).tenant.id;

  beforeAll(async () => { ({ client, db } = await freshDb()); });
  afterAll(async () => { await client?.end(); });

  it("seeds the built-in plans once and never overwrites an edit", async () => {
    await ensurePlans(db);
    await ensurePlans(db);
    expect((await listPlans(db)).map((p) => p.code)).toEqual(["basic", "standard", "professional", "enterprise"]);
    const std = (await getPlan(db, "standard"))!;
    await savePlan(db, { ...std, priceBands: [{ from: 1, to: null, monthly: 1500, yearly: 15000 }] }, false);
    await ensurePlans(db);
    expect((await getPlan(db, "standard"))!.priceBands[0].yearly).toBe(15000);
  });

  it("a new company gets its chosen plan, default Standard, with a free month", async () => {
    const t1 = await company("Default Co");
    const a = await tenantAccess(db, t1);
    expect(a.plan?.code).toBe("standard");
    expect(a.tenant.status).toBe("trial");
    expect(a.price.amount).toBe(15000);
    const t2 = await company("Basic Co", "basic");
    expect((await tenantAccess(db, t2)).features).toEqual(["quick", "pdf", "excel"]);
    await expect(assertFeature(db, t2, "payroll")).rejects.toThrow(/not included in your Basic plan/);
    await assertFeature(db, t2, "quick");
  });

  it("switches a single feature on or off for one company only", async () => {
    const t = await company("Pro Co", "professional");
    await setTenantPlan(db, t, { featuresOn: ["employee-portal"], featuresOff: ["whatsapp"] });
    const a = await tenantAccess(db, t);
    expect(a.features).toContain("employee-portal");
    expect(a.features).not.toContain("whatsapp");
    expect(a.limits.sites).toBe(3);
    const other = await company("Pro Co Two", "professional", 5);
    expect((await tenantAccess(db, other)).features).not.toContain("employee-portal");
    // a plan change reaches every company on the plan, except their own switches
    const pro = (await getPlan(db, "professional"))!;
    await savePlan(db, { ...pro, features: pro.features.filter((f) => f !== "shifts") }, false);
    expect((await tenantAccess(db, other)).features).not.toContain("shifts");
  });

  it("an import that would go over the employee limit saves nothing", async () => {
    const t = await company("Small Co", "standard");
    for (const [k, f] of [["clients", "01_Clients.csv"], ["sites", "02_Sites.csv"]] as const) await importCsv(db, t, getResource(k)!, readText(f));
    await setTenantPlan(db, t, { limitsOverride: { employees: 10 } });
    await expect(withinLimits(db, t, ["employees"], (tx) => importCsv(tx, t, getResource("employees")!, readText("09_Employees.csv")))).rejects.toThrow(/allows 10 active employees; this would make 24. Nothing was saved/);
    expect((await usage(db, t)).employees).toBe(0);
    await setTenantPlan(db, t, { limitsOverride: { employees: 30 } });
    const r = await withinLimits(db, t, ["employees"], (tx) => importCsv(tx, t, getResource("employees")!, readText("09_Employees.csv")));
    expect(r.inserted).toBe(24);
    // Professional allows 3 sites per licence; the company has 6: add-on sites lift the limit
    await setTenantPlan(db, t, { planCode: "professional", quantity: 1, limitsOverride: {} });
    await expect(assertLimit(db, t, "sites")).rejects.toThrow(/allows 3 sites; you have 6/);
    await setTenantPlan(db, t, { addons: { sites: 3 } });
    await expect(assertLimit(db, t, "sites")).rejects.toThrow(/allows 6 sites; you have 6/);
    await setTenantPlan(db, t, { addons: { sites: 4 } });
    await assertLimit(db, t, "sites");
    // a second licence doubles the limits
    await setTenantPlan(db, t, { quantity: 2, addons: {} });
    expect((await tenantAccess(db, t)).limits.sites).toBe(6);
  });

  it("logins are limited by kind (Standard: 1 Super Admin, no Site HR)", async () => {
    const t = await company("Team Co", "standard");
    await expect(assertLimit(db, t, "users")).rejects.toThrow(/allows 1 Super Admin logins; you have 1/);
    await expect(assertLimit(db, t, "siteHrs")).rejects.toThrow(/allows 0 Site HR logins/);
    for (let i = 0; i < 2; i++) await db.insert(schema.users).values({ tenantId: t, email: `hr${i}@teamco.example`, name: `HR ${i}`, passwordHash: "x", role: "owner" });
    await db.insert(schema.users).values({ tenantId: t, email: "site@teamco.example", name: "Site", passwordHash: "x", role: "sitehr" });
    expect(await usage(db, t)).toMatchObject({ users: 3, siteHrs: 1, divisionManagers: 0 });
    await expect(assertLimit(db, t, "users")).rejects.toThrow(/allows 1 Super Admin logins; you have 3/);
    await setTenantPlan(db, t, { limitsOverride: { users: null } });
    await assertLimit(db, t, "users");
  });

  it("custom plans: own code and name, checked, not deletable while used", async () => {
    const ent = (await getPlan(db, "enterprise"))!;
    await expect(savePlan(db, { ...ent, code: "Bad Code", name: "x" }, true)).rejects.toThrow(/Code/);
    await savePlan(db, { ...ent, code: "pro-plus-acme", name: "Professional Plus (Acme)", features: [...(await getPlan(db, "professional"))!.features, "employee-portal"], public: false }, true);
    await expect(savePlan(db, { ...ent, code: "pro-plus-acme", name: "again" }, true)).rejects.toThrow(/already exists/);
    expect((await listPlans(db, { publicOnly: true })).map((p) => p.code)).not.toContain("pro-plus-acme");
    const t = await company("Acme", "pro-plus-acme", 40);
    expect((await tenantAccess(db, t)).features).toContain("employee-portal");
    await expect(deletePlan(db, "pro-plus-acme")).rejects.toThrow(/1 companies use this plan/);
    await expect(deletePlan(db, "basic")).rejects.toThrow(/Built-in/);
    await expect(setTenantPlan(db, t, { planCode: "nope" })).rejects.toThrow(/Unknown plan/);
  });

  it("price bands by employees, agreed price, and a payment extends the licence", async () => {
    const ent = (await getPlan(db, "enterprise"))!;
    await savePlan(db, { ...ent, code: "ent-by-employees", name: "Enterprise by employees", priceUnit: "employees", priceBands: [{ from: 1, to: 10, monthly: 1000, yearly: 10000 }, { from: 11, to: 20, monthly: 1800, yearly: 18000 }, { from: 21, to: null, monthly: 2500, yearly: 25000 }] }, true);
    const t = await company("Big Co", "ent-by-employees", 15);
    expect((await tenantAccess(db, t)).limits.employees).toBe(15);
    await setTenantPlan(db, t, { billingCycle: "monthly" });
    expect((await tenantAccess(db, t)).price).toMatchObject({ amount: 1800, listAmount: 1800, agreed: false });
    await setTenantPlan(db, t, { agreedPrice: 1500 });
    expect((await tenantAccess(db, t)).price).toMatchObject({ amount: 1500, listAmount: 1800, agreed: true });
    const till = await recordPayment(db, t, { amount: 1500, reference: "INV-1" });
    const [row] = await db.select().from(schema.tenants).where(eq(schema.tenants.id, t));
    expect(row.status).toBe("active");
    expect(row.validTill).toBe(till);
    expect(row.notes).toContain("INV-1");
  });

  it("packages: seeded once, sold only with the right plan, priced less the discount, kept while bought", async () => {
    await ensurePackages(db);
    await ensurePackages(db);
    const pk = await listPackages(db);
    expect(pk.map((p) => p.code)).toEqual(["growth-5-50"]);
    const ent = (await getPlan(db, "enterprise"))!;
    await savePlan(db, { ...ent, priceBands: [{ from: 1, to: null, monthly: 5000, yearly: 50000 }], addonPrices: { ...ent.addonPrices, sites: { monthly: 500, yearly: 5000 }, employees: { monthly: 200, yearly: 2000 } } }, false);
    const t = await company("Pack Co", "enterprise");
    await setTenantPlan(db, t, { packages: [{ code: "growth-5-50", count: 1 }], addons: { siteHrs: 2 } });
    const a = await tenantAccess(db, t);
    expect(a.limits).toMatchObject({ sites: 15, employees: 100, siteHrs: 12 });
    expect(a.price.amount).toBe(50000 + 0 + Math.round((5 * 5000 + 5 * 2000) * 0.9));
    // not sold with Professional, and bad add-ons are refused
    const p = await company("Pack Pro", "professional");
    await expect(setTenantPlan(db, p, { packages: [{ code: "growth-5-50", count: 1 }] })).rejects.toThrow(/not sold with this plan/);
    await expect(setTenantPlan(db, p, { addons: { employees: 15 } })).rejects.toThrow(/bands of 10|does not sell/);
    await expect(setTenantPlan(db, p, { addons: { divisionManagers: 1 } })).rejects.toThrow(/does not sell/);
    // edit the package: the discount is editable; a bought package cannot be deleted, only taken off sale
    await savePackage(db, { ...pk[0], discountPct: 20 }, false);
    expect((await tenantAccess(db, t)).price.amount).toBe(50000 + Math.round(35000 * 0.8));
    await expect(deletePackage(db, "growth-5-50")).rejects.toThrow(/Switch it off instead/);
    await savePackage(db, { ...pk[0], active: false }, false);
    await setTenantPlan(db, t, { packages: [{ code: "growth-5-50", count: 2 }] }); // a company that has it keeps it
    await expect(savePackage(db, { ...pk[0], code: "growth-5-50" }, true)).rejects.toThrow(/already exists/);
    await savePackage(db, { code: "hr-3", name: "3 Site HRs", description: "", items: { siteHrs: 3 }, discountPct: 10, plans: [], active: true }, true);
    await deletePackage(db, "hr-3");
  });

  it("a new login counts against its own kind: Site HRs against Site HR logins", async () => {
    const t = await company("Login Co", "professional");
    const [o] = await db.select().from(schema.users).where(eq(schema.users.tenantId, t));
    const [s] = await db.insert(schema.clients).values({ tenantId: t, clientCode: "C1", clientName: "C1" }).returning();
    const site = (await db.insert(schema.sites).values({ tenantId: t, clientId: s.id, siteCode: "S1", siteName: "S1", stateName: "Tamil Nadu" }).returning())[0];
    const owner = { id: o.id, tenantId: t, role: "owner", features: (await tenantAccess(db, t)).features, allowedSiteIds: null };
    for (let i = 0; i < 3; i++) await addUser(db, owner, { name: `S${i}`, email: `s${i}@login.example`, role: "sitehr", passwordHash: "x", siteIds: [site.id] });
    await expect(addUser(db, owner, { name: "S4", email: "s4@login.example", role: "sitehr", passwordHash: "x", siteIds: [site.id] })).rejects.toThrow(/allows 3 Site HR logins/);
    await expect(addUser(db, owner, { name: "HO", email: "ho@login.example", role: "owner", passwordHash: "x" })).rejects.toThrow(/allows 1 Super Admin logins/);
    await setTenantPlan(db, t, { addons: { siteHrs: 1, users: 1 } });
    await addUser(db, owner, { name: "S4", email: "s4@login.example", role: "sitehr", passwordHash: "x", siteIds: [site.id] });
    await addUser(db, owner, { name: "HO", email: "ho@login.example", role: "owner", passwordHash: "x" });
  });
});