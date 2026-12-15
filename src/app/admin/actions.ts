"use server";
import { eq, sql } from "drizzle-orm";
import { redirect } from "next/navigation";
import { audit, hashPassword, passwordProblem, requireSuperAdmin } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { bugReports, tenants, users } from "@/lib/db/schema";
import { parseDate } from "@/lib/services/records";
import { createCompany } from "@/lib/tenant-setup";

const go = (path: string, k: "ok" | "err", m: string) => redirect(`${path}?${k}=${encodeURIComponent(m)}`);
const date = (v: FormDataEntryValue | null) => {
  const d = parseDate(String(v ?? ""));
  return d && d !== "invalid" ? d : null;
};

export async function createTenantAction(fd: FormData) {
  const u = await requireSuperAdmin();
  const companyName = String(fd.get("companyName") ?? "").trim();
  const ownerName = String(fd.get("ownerName") ?? "").trim();
  const ownerEmail = String(fd.get("ownerEmail") ?? "").trim().toLowerCase();
  const pw = String(fd.get("password") ?? "");
  if (!companyName || !ownerName || !/^[^\s@]+@[^\s@]+$/.test(ownerEmail)) go("/admin", "err", "Company, owner name and email are required.");
  const p = passwordProblem(pw);
  if (p) go("/admin", "err", p);
  const db = getDb();
  const [ex] = await db.select({ id: users.id }).from(users).where(sql`lower(${users.email}) = ${ownerEmail}`);
  if (ex) go("/admin", "err", "That email already has an account.");
  const { tenant } = await createCompany(db, { companyName, ownerName, ownerEmail, passwordHash: await hashPassword(pw), trialDays: Number(fd.get("trialDays") || process.env.TRIAL_DAYS || 30),
    planCode: String(fd.get("planCode") || "standard"), billingCycle: fd.get("billingCycle") === "monthly" ? "monthly" : "yearly", quantity: Number(fd.get("quantity") || 1) });
  await audit({ id: u.id, tenantId: null }, "tenant-create", "tenants", tenant.id, companyName);
  go(`/admin/tenants/${tenant.id}`, "ok", "Company created with default masters and a free demo.");
}

export async function updateTenantAction(id: number, fd: FormData) {
  const u = await requireSuperAdmin();
  const status = String(fd.get("status"));
  if (!["trial", "active", "suspended"].includes(status)) go(`/admin/tenants/${id}`, "err", "Bad status.");
  await getDb().update(tenants).set({
    status, trialEndsAt: date(fd.get("trialEndsAt")), validTill: date(fd.get("validTill")),
    contactEmail: String(fd.get("contactEmail") ?? "") || null, contactPhone: String(fd.get("contactPhone") ?? "") || null, notes: String(fd.get("notes") ?? "") || null,
  }).where(eq(tenants.id, id));
  await audit({ id: u.id, tenantId: null }, "tenant-update", "tenants", id, `${status} ${fd.get("validTill") ?? ""}`);
  go(`/admin/tenants/${id}`, "ok", "Saved.");
}

export async function updateBugAction(id: number, fd: FormData) {
  await requireSuperAdmin();
  const status = String(fd.get("status"));
  if (!["Open", "In Progress", "Fixed", "Retest Passed", "Rejected"].includes(status)) go("/admin/bugs", "err", "Bad status.");
  await getDb().update(bugReports).set({
    status, fixedInBuild: String(fd.get("fixedInBuild") ?? "") || null, developerNotes: String(fd.get("developerNotes") ?? "") || null, updatedAt: new Date(),
  }).where(eq(bugReports.id, id));
  go("/admin/bugs", "ok", `Bug #${id} updated.`);
}
