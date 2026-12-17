/**
 * Roles and site-only data: pure role rules, then on Postgres a Site HR and a Division Manager who see and change
 * only their own sites (records, uploads, months, documents, dashboard) and the user hierarchy. Needs TEST_DATABASE_URL for the second part.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import type postgres from "postgres";
import * as schema from "@/lib/db/schema";
import type { DB } from "@/lib/db";
import { featureForPath } from "@/lib/plans";
import { getResource } from "@/lib/resources";
import {
  canApprove, canColourSites, canManageMasters, canManageUser, creatableRoles, effectiveSites, isScopedRole, roleAllowsPath, roleAllowsResource, roleLabel, scopedBlock,
} from "@/lib/roles";
import { dashboard } from "@/lib/services/dashboard";
import { assertPeriodInSites, importAttendance, latestPeriods } from "@/lib/services/monthly";
import { setTenantPlan } from "@/lib/services/plans";
import { deleteRecord, exportCsv, getRecord, listRecords, saveRecord } from "@/lib/services/records";
import { addUser, deleteDivision, listUsers, saveDivision, setUserScope, toggleUser, type Actor } from "@/lib/services/users";
import { buildDocument } from "@/lib/registers/load";
import { readText } from "./helpers/fixtures";
import { decemberCompany, freshDb, periodFor, testUrl } from "./helpers/db";

describe("role rules", () => {
  it("names the roles the way the company sees them", () => {
    expect(roleLabel("owner")).toBe("Owner");
    expect(roleLabel("admin")).toBe("Admin");
    expect(roleLabel("division")).toBe("Division Manager");
    expect(roleLabel("sitehr")).toBe("Site HR");
    expect(roleLabel("superadmin")).toBe("Super Admin");
    expect(isScopedRole("sitehr") && isScopedRole("division") && !isScopedRole("owner") && !isScopedRole("hr")).toBe(true);
  });

  it("keeps a Site HR to the simple screens and away from masters", () => {
    for (const p of ["/dashboard", "/sites", "/monthly", "/monthly/12", "/joining/new", "/exits/3", "/reports", "/r/employees/5", "/r/monthly-inputs", "/settings/account"]) {
      expect(roleAllowsPath("sitehr", p), p).toBe(true);
    }
    for (const p of ["/r/minimum-wages", "/r/clients", "/r/salary-templates", "/r/sites", "/settings/company", "/settings/users", "/settings/licence", "/revisions", "/setup", "/quick"]) {
      expect(roleAllowsPath("sitehr", p), p).toBe(false);
    }
    expect(roleAllowsPath("division", "/settings/users")).toBe(true);
    expect(roleAllowsPath("division", "/settings/divisions")).toBe(false);
    expect(roleAllowsPath("owner", "/r/minimum-wages")).toBe(true);
    expect(roleAllowsResource("sitehr", "employees")).toBe(true);
    expect(roleAllowsResource("sitehr", "minimum-wages")).toBe(false);
    expect(featureForPath("/settings/divisions")).toBe("divisions");
  });

  it("gives masters to the Super Admin and approvals to those above Site HR", () => {
    expect(canManageMasters("owner") && canManageMasters("hr")).toBe(true);
    expect(canManageMasters("division") || canManageMasters("sitehr")).toBe(false);
    expect(canApprove("division") && !canApprove("sitehr") && !canApprove("viewer")).toBe(true);
    expect(canColourSites("owner") && canColourSites("division") && !canColourSites("sitehr") && !canColourSites("hr")).toBe(true);
  });

  it("lets each role create only the roles below it that the plan has", () => {
    expect(creatableRoles("owner", [])).toEqual(["admin", "hr", "viewer"]);
    expect(creatableRoles("owner", ["site-access"])).toEqual(["admin", "hr", "viewer", "sitehr"]);
    // an Admin adds everyone except Admins; nobody adds a second Owner
    expect(creatableRoles("admin", ["site-access"])).toEqual(["hr", "viewer", "sitehr"]);
    expect(creatableRoles("owner", ["site-access", "divisions", "employee-portal"])).not.toContain("owner");
    expect(creatableRoles("owner", ["site-access", "divisions"])).toContain("division");
    expect(creatableRoles("division", ["site-access", "divisions"])).toEqual(["sitehr"]);
    expect(creatableRoles("sitehr", ["site-access"])).toEqual([]);
    expect(creatableRoles("hr", ["site-access"])).toEqual([]);
  });

  it("lets someone above manage someone below, never sideways or up", () => {
    const owner = { id: 1, role: "owner", siteIds: null };
    const div = { id: 2, role: "division", siteIds: [10, 11] };
    expect(canManageUser(owner, { id: 2, role: "division", siteIds: [10, 11] })).toBe(true);
    expect(canManageUser(owner, { id: 1, role: "owner", siteIds: [] })).toBe(false);
    expect(canManageUser(div, { id: 3, role: "sitehr", siteIds: [10] })).toBe(true);
    expect(canManageUser(div, { id: 3, role: "sitehr", siteIds: [10, 12] })).toBe(false);
    expect(canManageUser(div, { id: 1, role: "owner", siteIds: [] })).toBe(false);
    expect(canManageUser({ id: 3, role: "sitehr", siteIds: [10] }, { id: 4, role: "sitehr", siteIds: [10] })).toBe(false);
  });

  it("works on the opened site, else every allowed site", () => {
    expect(effectiveSites(null, null)).toBeNull();
    expect(effectiveSites(null, 5)).toEqual([5]);
    expect(effectiveSites([1, 2], 2)).toEqual([2]);
    expect(effectiveSites([1, 2], 3)).toEqual([1, 2]);
  });

  it("blocks a scoped login whose plan lost site logins or that has no site", () => {
    expect(scopedBlock({ role: "owner", features: [], allowedSiteIds: null })).toBeNull();
    expect(scopedBlock({ role: "sitehr", features: [], allowedSiteIds: [1] })).toBe("plan");
    expect(scopedBlock({ role: "division", features: ["site-access"], allowedSiteIds: [1] })).toBe("plan");
    expect(scopedBlock({ role: "sitehr", features: ["site-access"], allowedSiteIds: [] })).toBe("nosite");
    expect(scopedBlock({ role: "sitehr", features: ["site-access"], allowedSiteIds: [1] })).toBeNull();
  });
});

const d = testUrl ? describe : describe.skip;

d("site-only data on Postgres", () => {
  let client: ReturnType<typeof postgres>;
  let db: DB;
  let tenantId: number;
  let tn: number, ka: number, kl: number;
  let owner: Actor;
  const features = ["site-access", "divisions", "masters", "payroll"];

  beforeAll(async () => {
    ({ client, db } = await freshDb());
    tenantId = await decemberCompany(db);
    await setTenantPlan(db, tenantId, { planCode: "enterprise", quantity: 10 });
    const s = await db.select().from(schema.sites).where(eq(schema.sites.tenantId, tenantId));
    const id = (code: string) => s.find((x) => x.siteCode === code)!.id;
    tn = id("FT-TN-01"); ka = id("FT-KA-01"); kl = id("FT-KL-01");
    const [o] = await db.select().from(schema.users).where(eq(schema.users.tenantId, tenantId));
    owner = { id: o.id, tenantId, role: "owner", features, allowedSiteIds: null };
  }, 120000);
  afterAll(async () => { await client?.end(); });

  it("lists, opens and changes only the Site HR's own workers", async () => {
    const res = getResource("placements")!;
    const all = await listRecords(db, tenantId, res, { pageSize: 1000 });
    const mine = await listRecords(db, tenantId, res, { pageSize: 1000, siteIds: [tn] });
    expect(mine.rows.length).toBeGreaterThan(0);
    expect(mine.rows.length).toBeLessThan(all.rows.length);
    expect(mine.rows.every((r) => r.siteId === tn)).toBe(true);
    const other = all.rows.find((r) => r.siteId === ka)!;
    expect(await getRecord(db, tenantId, res, other.id as number, [tn])).toBeNull();
    await expect(saveRecord(db, tenantId, res, other.id as number, { remarks: "x" }, { siteIds: [tn] })).rejects.toThrow(/not found/i);
    await expect(deleteRecord(db, tenantId, res, other.id as number, [tn])).rejects.toThrow(/not found/i);
    // moving one of my workers to another site is refused
    const own = mine.rows[0];
    await expect(saveRecord(db, tenantId, res, own.id as number, { siteId: ka }, { siteIds: [tn] })).rejects.toThrow();
    const emps = await listRecords(db, tenantId, getResource("employees")!, { pageSize: 1000, siteIds: [tn] });
    const allEmps = await listRecords(db, tenantId, getResource("employees")!, { pageSize: 1000 });
    expect(emps.rows.length).toBeLessThan(allEmps.rows.length);
    const csv = await exportCsv(db, tenantId, getResource("placements")!, [tn]);
    expect(csv.split("\n").filter(Boolean).length - 1).toBe(mine.rows.length);
    expect((await listRecords(db, tenantId, getResource("minimum-wages")!, { siteIds: [tn] })).rows).toEqual([]);
  });

  it("sees only its own months and refuses another site's attendance and months", async () => {
    const ps = await latestPeriods(db, tenantId, 200, [tn]);
    expect(ps.length).toBe(1);
    expect(ps[0].siteCode).toBe("FT-TN-01");
    const kaP = await periodFor(db, tenantId, "FT-KA-01");
    await expect(assertPeriodInSites(db, tenantId, kaP.p.id, [tn])).rejects.toThrow();
    await assertPeriodInSites(db, tenantId, (await periodFor(db, tenantId, "FT-TN-01")).p.id, [tn]);
    const att = await importAttendance(db, tenantId, owner.id, "dec.csv", readText("11_Attendance_Dec2026_all_sites.csv"), [tn]);
    expect(att.errors.some((e) => /not one of your sites/.test(JSON.stringify(e)))).toBe(true);
    expect(att.periodIds.every((id) => id === ps[0].p.id)).toBe(true);
  });

  it("builds documents only for the user's sites, whatever the URL asks for", async () => {
    const tnP = await periodFor(db, tenantId, "FT-TN-01");
    const kaP = await periodFor(db, tenantId, "FT-KA-01");
    const r = await buildDocument(db, tenantId, { doc: "wage-register", periods: `${tnP.p.id},${kaP.p.id}`, scopeSites: [tn] });
    if ("error" in r) throw new Error(r.error);
    expect(r.periodIds).toEqual([tnP.p.id]);
    const none = await buildDocument(db, tenantId, { doc: "wage-register", periods: `${kaP.p.id}`, scopeSites: [tn] });
    // another site's month alone gives an empty document: no workers, no months
    if (!("error" in none)) {
      expect(none.periodIds).toEqual([]);
      expect(none.months).toEqual([]);
    }
  });

  it("counts the dashboard for the user's sites only", async () => {
    const whole = await dashboard(db, tenantId);
    const site = await dashboard(db, tenantId, [tn]);
    expect(site.sites.length).toBe(1);
    expect(whole.sites.length).toBe(6);
    expect(JSON.stringify(site.c)).not.toEqual(JSON.stringify(whole.c));
  });

  it("Super Admin makes divisions and managers; a manager adds Site HRs for their own sites only", async () => {
    const south = await saveDivision(db, tenantId, { name: "South", siteIds: [tn, ka] });
    await expect(saveDivision(db, tenantId, { name: "West", siteIds: [ka] })).rejects.toThrow(/already in the division "South"/);
    await expect(saveDivision(db, tenantId, { name: "south", siteIds: [] })).rejects.toThrow(/name/);
    const mgrId = await addUser(db, owner, { name: "Div Mgr", email: "div@sunrise.example", role: "division", passwordHash: "x", divisionId: south });
    await expect(addUser(db, owner, { name: "Dup", email: "DIV@sunrise.example", role: "hr", passwordHash: "x" })).rejects.toThrow(/already has an account/);
    const mgr: Actor = { id: mgrId, tenantId, role: "division", features, allowedSiteIds: [tn, ka] };
    const hrId = await addUser(db, mgr, { name: "TN HR", email: "tnhr@sunrise.example", role: "sitehr", passwordHash: "x", siteIds: [tn] });
    await expect(addUser(db, mgr, { name: "KL HR", email: "klhr@sunrise.example", role: "sitehr", passwordHash: "x", siteIds: [kl] })).rejects.toThrow(/your own sites/);
    await expect(addUser(db, mgr, { name: "HO", email: "ho@sunrise.example", role: "hr", passwordHash: "x" })).rejects.toThrow(/cannot create/);
    await expect(addUser(db, mgr, { name: "No site", email: "ns@sunrise.example", role: "sitehr", passwordHash: "x", siteIds: [] })).rejects.toThrow(/at least one site/);
    const seen = await listUsers(db, mgr);
    expect(seen.map((u) => u.email).sort()).toEqual(["div@sunrise.example", "tnhr@sunrise.example"]);
    expect(seen.find((u) => u.id === hrId)!.manageable).toBe(true);
    const [links] = await db.select().from(schema.userSites).where(and(eq(schema.userSites.userId, hrId), eq(schema.userSites.siteId, tn)));
    expect(links).toBeTruthy();
    // the manager switches the Site HR off and on, and moves them to another of the division's sites
    expect((await toggleUser(db, mgr, hrId)).active).toBe(false);
    expect((await toggleUser(db, mgr, hrId)).active).toBe(true);
    await setUserScope(db, mgr, hrId, { siteIds: [ka] });
    await expect(setUserScope(db, mgr, hrId, { siteIds: [kl] })).rejects.toThrow(/your own sites/);
    // a Site HR cannot manage anyone; the manager cannot touch the Super Admin or themself
    const hr: Actor = { id: hrId, tenantId, role: "sitehr", features, allowedSiteIds: [ka] };
    await expect(toggleUser(db, hr, mgrId)).rejects.toThrow();
    await expect(toggleUser(db, mgr, owner.id)).rejects.toThrow(/above/);
    await expect(toggleUser(db, mgr, mgrId)).rejects.toThrow(/own login/);
    expect((await listUsers(db, hr)).map((u) => u.id)).toEqual([hrId]);
    // a division with a manager cannot be deleted
    await expect(deleteDivision(db, tenantId, south)).rejects.toThrow(/still looks after/);
  });

  it("refuses a Site HR or Division Manager the plan does not have", async () => {
    const basic: Actor = { ...owner, features: [] };
    await expect(addUser(db, basic, { name: "X", email: "x1@sunrise.example", role: "sitehr", passwordHash: "x", siteIds: [tn] })).rejects.toThrow(/cannot create/);
    const pro: Actor = { ...owner, features: ["site-access"] };
    await expect(addUser(db, pro, { name: "X", email: "x2@sunrise.example", role: "division", passwordHash: "x", divisionId: 1 })).rejects.toThrow(/cannot create/);
  });
});
