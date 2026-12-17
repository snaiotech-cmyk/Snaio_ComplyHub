/**
 * The Developer Admin's company actions: edit the details, archive (sign-in stops, the company leaves the list),
 * restore, and delete for ever (only an archived company, after typing its name).
 */
import { and, eq, inArray, isNull, ne } from "drizzle-orm";
import type { DB } from "../db";
import { sessions, tenants, users } from "../db/schema";
import { UserError } from "./monthly";

export interface CompanyEdit { name: string; contactEmail: string; contactPhone: string; status: string; trialEndsAt: string | null; validTill: string | null; notes: string }

const STATUSES = ["trial", "active", "suspended"];
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function company(db: DB, id: number) {
  const [t] = await db.select().from(tenants).where(and(eq(tenants.id, id), ne(tenants.status, "platform")));
  if (!t) throw new UserError("Company not found.");
  return t;
}

export async function updateCompany(db: DB, id: number, e: CompanyEdit) {
  await company(db, id);
  const name = e.name.trim();
  if (name.length < 2) throw new UserError("Enter the company name.");
  if (!STATUSES.includes(e.status)) throw new UserError("Pick a status.");
  const contactEmail = e.contactEmail.trim().toLowerCase();
  if (contactEmail && !EMAIL.test(contactEmail)) throw new UserError("The contact email is not valid.");
  const [dup] = await db.select({ id: tenants.id }).from(tenants).where(and(ne(tenants.id, id), isNull(tenants.archivedAt), eq(tenants.name, name)));
  if (dup) throw new UserError("Another company already has that name.");
  await db.update(tenants).set({ name, contactEmail: contactEmail || null, contactPhone: e.contactPhone.trim() || null, status: e.status,
    trialEndsAt: e.trialEndsAt, validTill: e.validTill, notes: e.notes.trim() || null }).where(eq(tenants.id, id));
}

/** Archives a company: nobody can sign in and everyone is signed out. Its data stays until deleted for ever. */
export async function archiveCompany(db: DB, id: number) {
  const t = await company(db, id);
  if (t.archivedAt) throw new UserError("This company is already archived.");
  await db.transaction(async (tx) => {
    await tx.update(tenants).set({ archivedAt: new Date() }).where(eq(tenants.id, id));
    const ids = (await tx.select({ id: users.id }).from(users).where(eq(users.tenantId, id))).map((u) => u.id);
    if (ids.length) await tx.delete(sessions).where(inArray(sessions.userId, ids));
  });
  return t.name;
}

export async function restoreCompany(db: DB, id: number) {
  const t = await company(db, id);
  if (!t.archivedAt) throw new UserError("This company is not archived.");
  await db.update(tenants).set({ archivedAt: null }).where(eq(tenants.id, id));
  return t.name;
}

/** Erases an archived company and every record of it. `typedName` must match the company name. */
export async function deleteCompanyForever(db: DB, id: number, typedName: string) {
  const t = await company(db, id);
  if (!t.archivedAt) throw new UserError("Archive the company first; only an archived company can be deleted for ever.");
  if (typedName.trim().toLowerCase() !== t.name.trim().toLowerCase()) throw new UserError("Type the company name exactly to delete it for ever.");
  await db.delete(tenants).where(eq(tenants.id, id));
  return t.name;
}
