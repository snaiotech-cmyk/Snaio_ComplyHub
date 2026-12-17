"use server";
import { and, eq, sql } from "drizzle-orm";
import { redirect } from "next/navigation";
import { audit, hashPassword, passwordProblem, requireSuperAdmin } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { sessions, tenants, users } from "@/lib/db/schema";
import { replyBug, updateBug } from "@/lib/services/bugs";
import { sendChat } from "@/lib/services/chat";
import { markRead, sendNotice } from "@/lib/services/notify";
import { parseDate } from "@/lib/services/records";
import { createCompany } from "@/lib/tenant-setup";
import { archiveCompany, deleteCompanyForever, restoreCompany, updateCompany } from "@/lib/services/companies";

const go = (path: string, k: "ok" | "err", m: string) => redirect(`${path}${path.includes("?") ? "&" : "?"}${k}=${encodeURIComponent(m)}`);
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
  if (!companyName || !ownerName || !/^[^\s@]+@[^\s@]+$/.test(ownerEmail)) go("/admin/companies", "err", "Company, owner name and email are required.");
  const p = passwordProblem(pw);
  if (p) go("/admin/companies", "err", p);
  const db = getDb();
  const [ex] = await db.select({ id: users.id }).from(users).where(sql`lower(${users.email}) = ${ownerEmail}`);
  if (ex) go("/admin/companies", "err", "That email already has an account.");
  const { tenant } = await createCompany(db, { companyName, ownerName, ownerEmail, passwordHash: await hashPassword(pw), trialDays: Number(fd.get("trialDays") || process.env.TRIAL_DAYS || 30),
    planCode: String(fd.get("planCode") || "standard"), billingCycle: fd.get("billingCycle") === "monthly" ? "monthly" : "yearly", quantity: Number(fd.get("quantity") || 1) });
  await audit({ id: u.id, tenantId: null }, "tenant-create", "tenants", tenant.id, companyName);
  go(`/admin/tenants/${tenant.id}`, "ok", "Company created with default masters and a free demo.");
}

export async function updateTenantAction(id: number, fd: FormData) {
  const u = await requireSuperAdmin();
  const path = `/admin/tenants/${id}`;
  try {
    await updateCompany(getDb(), id, {
      name: String(fd.get("name") ?? ""), status: String(fd.get("status") ?? ""), trialEndsAt: date(fd.get("trialEndsAt")), validTill: date(fd.get("validTill")),
      contactEmail: String(fd.get("contactEmail") ?? ""), contactPhone: String(fd.get("contactPhone") ?? ""), notes: String(fd.get("notes") ?? ""),
    });
  } catch (e) {
    go(path, "err", (e as Error).message);
  }
  await audit({ id: u.id, tenantId: null }, "tenant-update", "tenants", id, `${fd.get("name")} ${fd.get("status")} ${fd.get("validTill") ?? ""}`);
  go(path, "ok", "Company details saved.");
}

export async function archiveTenantAction(id: number) {
  const u = await requireSuperAdmin();
  let name = "";
  try { name = await archiveCompany(getDb(), id); } catch (e) { go(`/admin/tenants/${id}`, "err", (e as Error).message); }
  await audit({ id: u.id, tenantId: null }, "tenant-archive", "tenants", id, name);
  go("/admin/companies?view=archived", "ok", `${name} archived. Nobody there can sign in. Restore it or delete it for ever from here.`);
}

export async function restoreTenantAction(id: number) {
  const u = await requireSuperAdmin();
  let name = "";
  try { name = await restoreCompany(getDb(), id); } catch (e) { go("/admin/companies?view=archived", "err", (e as Error).message); }
  await audit({ id: u.id, tenantId: null }, "tenant-restore", "tenants", id, name);
  go(`/admin/tenants/${id}`, "ok", `${name} restored. Its users can sign in again.`);
}

export async function deleteTenantAction(id: number, fd: FormData) {
  const u = await requireSuperAdmin();
  let name = "";
  try { name = await deleteCompanyForever(getDb(), id, String(fd.get("confirmName") ?? "")); } catch (e) { go(`/admin/tenants/${id}?tab=danger`, "err", (e as Error).message); }
  await audit({ id: u.id, tenantId: null }, "tenant-delete", "tenants", id, name);
  go("/admin/companies?view=archived", "ok", `${name} and all its records were deleted for ever.`);
}

export async function updateBugAction(id: number, fd: FormData) {
  const u = await requireSuperAdmin();
  try {
    await updateBug(getDb(), id, { status: String(fd.get("status")), priority: String(fd.get("priority") ?? ""), fixedInBuild: String(fd.get("fixedInBuild") ?? ""), developerNotes: String(fd.get("developerNotes") ?? "") });
  } catch (e) {
    go(`/admin/bugs/${id}`, "err", (e as Error).message);
  }
  await audit({ id: u.id, tenantId: null }, "bug-update", "bug_reports", id, String(fd.get("status")));
  go(`/admin/bugs/${id}`, "ok", `Bug #${id} updated.`);
}

export async function replyBugAction(id: number, fd: FormData) {
  const u = await requireSuperAdmin();
  try {
    await replyBug(getDb(), id, "developer", u.id, String(fd.get("body") ?? ""), null);
  } catch (e) {
    go(`/admin/bugs/${id}`, "err", (e as Error).message);
  }
  go(`/admin/bugs/${id}`, "ok", "Reply sent. The company's Super Admin is told in the app and by email.");
}

export async function chatAction(tenantId: number, fd: FormData) {
  const u = await requireSuperAdmin();
  const f = fd.get("file");
  const file = f instanceof File && f.size ? { name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) } : undefined;
  try {
    await sendChat(getDb(), tenantId, "developer", u.id, String(fd.get("body") ?? ""), file);
  } catch (e) {
    go(`/admin/chat/${tenantId}`, "err", (e as Error).message);
  }
  redirect(`/admin/chat/${tenantId}#end`);
}

export async function noticeAction(fd: FormData) {
  const u = await requireSuperAdmin();
  const ids = fd.get("to") === "chosen" ? fd.getAll("tenant").map(Number).filter(Boolean) : [];
  if (fd.get("to") === "chosen" && !ids.length) go("/admin/notices", "err", "Tick the companies to send to, or choose every company.");
  let n = 0;
  try {
    n = await sendNotice(getDb(), u.id, String(fd.get("title") ?? ""), String(fd.get("body") ?? ""), ids);
  } catch (e) {
    go("/admin/notices", "err", (e as Error).message);
  }
  await audit({ id: u.id, tenantId: null }, "notice-send", "developer_notices", undefined, `${n} companies: ${String(fd.get("title"))}`);
  go("/admin/notices", "ok", `Notice sent to the Super Admins of ${n} ${n === 1 ? "company" : "companies"}, in the app and by email.`);
}

export async function readAllAction() {
  await requireSuperAdmin();
  await markRead(getDb(), null);
  go("/admin/notifications", "ok", "All marked read.");
}

/** Adds someone to the Developer Admin team. They confirm their email with a code at the first sign-in. */
export async function addTeamAction(fd: FormData) {
  const u = await requireSuperAdmin();
  const email = String(fd.get("email") ?? "").trim().toLowerCase();
  const name = String(fd.get("name") ?? "").trim();
  const pw = String(fd.get("password") ?? "");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !name) go("/admin/team", "err", "Enter a name and a valid email.");
  const p = passwordProblem(pw);
  if (p) go("/admin/team", "err", p);
  const db = getDb();
  const [ex] = await db.select({ id: users.id }).from(users).where(sql`lower(${users.email}) = ${email}`);
  if (ex) go("/admin/team", "err", "That email already has an account.");
  await db.insert(users).values({ email, name, role: "superadmin", tenantId: null, passwordHash: await hashPassword(pw) });
  await audit({ id: u.id, tenantId: null }, "team-add", "users", undefined, email);
  go("/admin/team", "ok", `${email} added. Share the password privately; they confirm their email with a code at the first sign-in.`);
}

export async function toggleTeamAction(id: number) {
  const u = await requireSuperAdmin();
  if (id === u.id) go("/admin/team", "err", "You cannot switch yourself off.");
  const db = getDb();
  const [t] = await db.select().from(users).where(and(eq(users.id, id), eq(users.role, "superadmin")));
  if (!t) go("/admin/team", "err", "Not found.");
  await db.update(users).set({ active: !t!.active }).where(eq(users.id, id));
  if (t!.active) await db.delete(sessions).where(eq(sessions.userId, id));
  await audit({ id: u.id, tenantId: null }, t!.active ? "team-off" : "team-on", "users", id);
  go("/admin/team", "ok", `${t!.email} switched ${t!.active ? "off" : "on"}.`);
}