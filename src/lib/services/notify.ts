/**
 * Notifications in the app, plus the same by email.
 * A company's notifications go only to its admins (the Owner and Admins). The Super Admin team's go to every
 * platform admin (role superadmin), or to the developer email in Email settings (or DEVELOPER_EMAIL) when that is set.
 */
import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import type { DB } from "../db";
import { developerNotices, notifications, tenants, users } from "../db/schema";
import { developerAddresses, sendMail } from "./mail";
import { UserError } from "./monthly";

export interface Note { kind: "notice" | "bug" | "chat" | "renewal" | "act" | "system"; title: string; body?: string; link?: string | null; dedupeKey?: string }

const appUrl = () => (process.env.APP_URL ?? "").replace(/\/+$/, "");
const mailText = (n: Note) => `${n.title}\n\n${n.body ?? ""}${n.link ? `\n\nOpen: ${appUrl()}${n.link}` : ""}\n`;

/** Active Super Admin emails of a company. */
export async function ownerEmails(db: DB, tenantId: number) {
  return (await db.select({ e: users.email }).from(users).where(and(eq(users.tenantId, tenantId), inArray(users.role, ["owner", "admin"]), eq(users.active, true)))).map((r) => r.e);
}

export async function developerEmails(db: DB) {
  const set = await developerAddresses(db);
  if (set.length) return set;
  return (await db.select({ e: users.email }).from(users).where(and(eq(users.role, "superadmin"), eq(users.active, true)))).map((r) => r.e);
}

/** Saves one notification; false when one with the same dedupe key exists already. */
async function save(db: DB, tenantId: number | null, n: Note) {
  const rows = await db.insert(notifications).values({ tenantId, kind: n.kind, title: n.title.slice(0, 300), body: (n.body ?? "").slice(0, 4000), link: n.link ?? null, dedupeKey: n.dedupeKey ?? null })
    .onConflictDoNothing().returning({ id: notifications.id });
  return rows.length > 0;
}

/** To a company's admins: in the app and by email. */
export async function notifyCompany(db: DB, tenantId: number, n: Note, opts: { email?: boolean } = {}) {
  if (!(await save(db, tenantId, n))) return false;
  // all at once, so a slow or broken mail server costs one wait, not one per person
  if (opts.email !== false) await Promise.all((await ownerEmails(db, tenantId)).map((to) => sendMail(db, { to, subject: n.title, text: mailText(n), tenantId })));
  return true;
}

/** To the Super Admin team: in the app and by email. */
export async function notifyDevelopers(db: DB, n: Note, opts: { email?: boolean; tenantId?: number | null } = {}) {
  if (!(await save(db, null, n))) return false;
  if (opts.email !== false) await Promise.all((await developerEmails(db)).map((to) => sendMail(db, { to, subject: n.title, text: mailText(n), tenantId: opts.tenantId ?? null })));
  return true;
}

/** tenantId null = the Super Admin team's list. */
export async function listNotifications(db: DB, tenantId: number | null, limit = 100) {
  return db.select().from(notifications).where(tenantId == null ? isNull(notifications.tenantId) : eq(notifications.tenantId, tenantId)).orderBy(desc(notifications.id)).limit(limit);
}

export async function unreadCount(db: DB, tenantId: number | null) {
  const [r] = await db.select({ n: sql<number>`count(*)::int` }).from(notifications)
    .where(and(tenantId == null ? isNull(notifications.tenantId) : eq(notifications.tenantId, tenantId), isNull(notifications.readAt)));
  return r.n;
}

/** Marks some (or all) of a list read. */
export async function markRead(db: DB, tenantId: number | null, ids?: number[]) {
  await db.update(notifications).set({ readAt: new Date() }).where(and(
    tenantId == null ? isNull(notifications.tenantId) : eq(notifications.tenantId, tenantId), isNull(notifications.readAt),
    ids ? inArray(notifications.id, ids.length ? ids : [-1]) : undefined,
  ));
}

/** A notice from the Super Admin to the admins of every company, or of the chosen ones. */
export async function sendNotice(db: DB, by: number, title: string, body: string, tenantIds: number[] = []) {
  title = title.trim();
  body = body.trim();
  if (!title || !body) throw new UserError("Write a title and the message.");
  const targets = await db.select({ id: tenants.id }).from(tenants)
    .where(and(sql`${tenants.status} <> 'platform' and ${tenants.archivedAt} is null`, tenantIds.length ? inArray(tenants.id, tenantIds) : undefined));
  if (!targets.length) throw new UserError("No company to send to.");
  const [n] = await db.insert(developerNotices).values({ title, body, tenantIds, sentTo: targets.length, sentBy: by }).returning({ id: developerNotices.id });
  for (const t of targets) await notifyCompany(db, t.id, { kind: "notice", title, body, link: "/notifications", dedupeKey: `notice-${n.id}-${t.id}` });
  return targets.length;
}
