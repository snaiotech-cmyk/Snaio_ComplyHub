/**
 * The four company roles (Super Admin, Division Manager, Site HR, Employee) and the Developer Admin's company actions
 * (edit, archive, restore, delete for ever). The role rules run always; the rest needs TEST_DATABASE_URL.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import type postgres from "postgres";
import * as schema from "@/lib/db/schema";
import type { DB } from "@/lib/db";
import { canApprove, canManageMasters, canManageUser, creatableRoles, isCompanyAdmin, roleAllowsPath, roleLabel } from "@/lib/roles";
import { archiveCompany, deleteCompanyForever, restoreCompany, updateCompany } from "@/lib/services/companies";
import { ownerEmails } from "@/lib/services/notify";
import { addUser, type Actor } from "@/lib/services/users";
import { createCompany } from "@/lib/tenant-setup";
import { freshDb, testUrl } from "./helpers/db";

describe("four company roles", () => {
  it("names the roles the way the company sees them", () => {
    expect(roleLabel("owner")).toBe("Super Admin");
    expect(roleLabel("division")).toBe("Division Manager");
    expect(roleLabel("sitehr")).toBe("Site HR");
    expect(roleLabel("employee")).toBe("Employee");
    expect(roleLabel("superadmin")).toBe("Developer Admin");
  });

  it("lets only the Super Admin run the company", () => {
    expect(isCompanyAdmin("owner")).toBe(true);
    for (const r of ["division", "sitehr", "employee", "superadmin"]) expect(isCompanyAdmin(r), r).toBe(false);
    expect(canManageMasters("owner") && !canManageMasters("division") && !canManageMasters("sitehr")).toBe(true);
    expect(canApprove("owner") && canApprove("division") && !canApprove("sitehr")).toBe(true);
  });

  it("keeps the licence screen for the Super Admin", () => {
    expect(roleAllowsPath("owner", "/settings/licence")).toBe(true);
    for (const r of ["division", "sitehr"]) expect(roleAllowsPath(r, "/settings/licence"), r).toBe(false);
  });

  it("offers the roles each plan has", () => {
    expect(creatableRoles("owner", [])).toEqual(["owner"]);
    expect(creatableRoles("owner", ["site-access"])).toEqual(["owner", "sitehr"]);
    expect(creatableRoles("owner", ["site-access", "divisions", "employee-portal"])).toEqual(["owner", "sitehr", "division", "employee"]);
  });

  it("lets someone above manage someone below, never themself", () => {
    const sa = { id: 1, role: "owner", siteIds: null };
    expect(canManageUser(sa, { id: 2, role: "owner", siteIds: [] })).toBe(true);
    expect(canManageUser(sa, { id: 1, role: "owner", siteIds: [] })).toBe(false);
    expect(canManageUser({ id: 3, role: "division", siteIds: [10] }, { id: 1, role: "owner", siteIds: [] })).toBe(false);
  });
});

const d = testUrl ? describe : describe.skip;

d("Super Admins and company actions on Postgres", () => {
  let client: postgres.Sql;
  let db: DB;
  let tenantId: number;
  let ownerId: number;
  const actor = (id: number, role: string): Actor => ({ id, tenantId, role, features: ["site-access"], allowedSiteIds: null });

  beforeAll(async () => {
    ({ client, db } = await freshDb());
    const { tenant, user } = await createCompany(db, { companyName: "Omega Services", ownerName: "Olivia", ownerEmail: "olivia@omega.test", passwordHash: "x",
      planCode: "enterprise", quantity: 5 });
    tenantId = tenant.id;
    ownerId = user.id;
  });
  afterAll(async () => { await client?.end(); });

  it("lets the Super Admin add a Site HR, and another Super Admin only within the licence", async () => {
    await addUser(db, actor(ownerId, "owner"), { name: "Arun", email: "arun@omega.test", role: "owner", passwordHash: "x" });
    expect((await ownerEmails(db, tenantId)).sort()).toEqual(["arun@omega.test", "olivia@omega.test"]);
    await expect(addUser(db, actor(ownerId, "owner"), { name: "Old HR", email: "hr@omega.test", role: "hr", passwordHash: "x" })).rejects.toThrow(/cannot create/);
  });

  it("edits the company details and refuses bad ones", async () => {
    const base = { name: "Omega Services Pvt Ltd", contactEmail: "Accounts@Omega.test", contactPhone: "98400 00000", status: "active", trialEndsAt: null, validTill: "2027-12-31", notes: "PO 12" };
    await updateCompany(db, tenantId, base);
    const [t] = await db.select().from(schema.tenants).where(eq(schema.tenants.id, tenantId));
    expect(t).toMatchObject({ name: "Omega Services Pvt Ltd", contactEmail: "accounts@omega.test", status: "active", validTill: "2027-12-31" });
    await expect(updateCompany(db, tenantId, { ...base, name: "" })).rejects.toThrow(/company name/);
    await expect(updateCompany(db, tenantId, { ...base, status: "archived" })).rejects.toThrow(/status/);
    await expect(updateCompany(db, tenantId, { ...base, contactEmail: "nope" })).rejects.toThrow(/email/);
  });

  it("archives (signing everyone out), restores, and deletes for ever only after archiving and typing the name", async () => {
    const [arun] = await db.select().from(schema.users).where(eq(schema.users.email, "arun@omega.test"));
    await db.insert(schema.sessions).values({ id: "omega-session", userId: arun.id, expiresAt: new Date(Date.now() + 3600_000) });
    await expect(deleteCompanyForever(db, tenantId, "Omega Services Pvt Ltd")).rejects.toThrow(/Archive the company first/);
    await archiveCompany(db, tenantId);
    expect(await db.select().from(schema.sessions).where(eq(schema.sessions.userId, arun.id))).toHaveLength(0);
    await expect(archiveCompany(db, tenantId)).rejects.toThrow(/already archived/);
    await restoreCompany(db, tenantId);
    expect((await db.select().from(schema.tenants).where(eq(schema.tenants.id, tenantId)))[0].archivedAt).toBeNull();
    await archiveCompany(db, tenantId);
    await expect(deleteCompanyForever(db, tenantId, "Omega")).rejects.toThrow(/exactly/);
    await deleteCompanyForever(db, tenantId, " omega services pvt ltd ");
    expect(await db.select().from(schema.tenants).where(eq(schema.tenants.id, tenantId))).toHaveLength(0);
    expect(await db.select().from(schema.users).where(eq(schema.users.tenantId, tenantId))).toHaveLength(0);
    await expect(restoreCompany(db, tenantId)).rejects.toThrow(/not found/);
  });
});
