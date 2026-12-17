/**
 * The Owner and Admin roles inside a company, handing over ownership, and the Super Admin's company actions
 * (edit, archive, restore, delete for ever). The role rules run always; the rest needs TEST_DATABASE_URL.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import type postgres from "postgres";
import * as schema from "@/lib/db/schema";
import type { DB } from "@/lib/db";
import { canApprove, canManageMasters, canManageUser, isCompanyAdmin, roleAllowsPath } from "@/lib/roles";
import { archiveCompany, deleteCompanyForever, restoreCompany, updateCompany } from "@/lib/services/companies";
import { ownerEmails } from "@/lib/services/notify";
import { addUser, toggleUser, transferOwnership, type Actor } from "@/lib/services/users";
import { createCompany } from "@/lib/tenant-setup";
import { freshDb, testUrl } from "./helpers/db";

describe("Owner and Admin rules", () => {
  it("lets the Owner and Admins run the company", () => {
    expect(isCompanyAdmin("owner") && isCompanyAdmin("admin")).toBe(true);
    expect(isCompanyAdmin("hr") || isCompanyAdmin("superadmin")).toBe(false);
    expect(canManageMasters("admin") && canApprove("admin")).toBe(true);
  });

  it("keeps the licence screen for the Owner alone", () => {
    expect(roleAllowsPath("owner", "/settings/licence")).toBe(true);
    for (const r of ["admin", "hr", "viewer", "division", "sitehr"]) expect(roleAllowsPath(r, "/settings/licence"), r).toBe(false);
    expect(roleAllowsPath("admin", "/settings/users")).toBe(true);
  });

  it("never lets anyone manage the Owner, and keeps Admins from managing each other", () => {
    const owner = { id: 1, role: "owner", siteIds: null };
    const admin = { id: 2, role: "admin", siteIds: null };
    expect(canManageUser(owner, { id: 2, role: "admin", siteIds: [] })).toBe(true);
    expect(canManageUser(admin, { id: 1, role: "owner", siteIds: [] })).toBe(false);
    expect(canManageUser(admin, { id: 3, role: "admin", siteIds: [] })).toBe(false);
    expect(canManageUser(admin, { id: 4, role: "hr", siteIds: [] })).toBe(true);
  });
});

const d = testUrl ? describe : describe.skip;

d("Owner, Admins and company actions on Postgres", () => {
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

  it("lets the Owner add an Admin, and an Admin add HR but not another Admin", async () => {
    const adminId = await addUser(db, actor(ownerId, "owner"), { name: "Arun", email: "arun@omega.test", role: "admin", passwordHash: "x" });
    await expect(addUser(db, actor(adminId, "admin"), { name: "Bala", email: "bala@omega.test", role: "admin", passwordHash: "x" })).rejects.toThrow(/cannot create/);
    await addUser(db, actor(adminId, "admin"), { name: "Hema", email: "hema@omega.test", role: "hr", passwordHash: "x" });
    await expect(toggleUser(db, actor(adminId, "admin"), ownerId)).rejects.toThrow(/above/);
    expect((await ownerEmails(db, tenantId)).sort()).toEqual(["arun@omega.test", "olivia@omega.test"]);
  });

  it("hands ownership to an active Admin only", async () => {
    const [arun] = await db.select().from(schema.users).where(eq(schema.users.email, "arun@omega.test"));
    const [hema] = await db.select().from(schema.users).where(eq(schema.users.email, "hema@omega.test"));
    await expect(transferOwnership(db, actor(arun.id, "admin"), ownerId)).rejects.toThrow(/Only the Owner/);
    await expect(transferOwnership(db, actor(ownerId, "owner"), hema.id)).rejects.toThrow(/active Admin/);
    expect(await transferOwnership(db, actor(ownerId, "owner"), arun.id)).toBe("arun@omega.test");
    const roles = Object.fromEntries((await db.select().from(schema.users).where(eq(schema.users.tenantId, tenantId))).map((u) => [u.email, u.role]));
    expect(roles).toMatchObject({ "arun@omega.test": "owner", "olivia@omega.test": "admin", "hema@omega.test": "hr" });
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
