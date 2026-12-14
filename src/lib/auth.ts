import "server-only";
import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { and, eq, gt, sql } from "drizzle-orm";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { getDb } from "./db";
import { auditLog, sessions, tenants, users } from "./db/schema";
import { licenceState } from "./licence";

const COOKIE = "ch_session";
const SESSION_DAYS = 7;
const MAX_FAILED = 5;
const LOCK_MINUTES = 15;

export type Role = "owner" | "hr" | "viewer" | "superadmin";

export interface CurrentUser {
  id: number;
  tenantId: number | null;
  email: string;
  name: string;
  role: Role;
  tenantName: string | null;
  licence: ReturnType<typeof licenceState>;
}

let dummyHash: string | undefined;
const sha256 = (s: string) => crypto.createHash("sha256").update(s).digest("hex");

export async function hashPassword(pw: string) {
  return bcrypt.hash(pw, 12);
}

export function passwordProblem(pw: string): string | null {
  if (pw.length < 10) return "Password must be at least 10 characters.";
  if (!/[A-Za-z]/.test(pw) || !/[0-9]/.test(pw)) return "Password must contain letters and numbers.";
  return null;
}

export async function createSession(userId: number) {
  const token = crypto.randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86400000);
  await getDb().insert(sessions).values({ id: sha256(token), userId, expiresAt });
  const jar = await cookies();
  jar.set(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: (process.env.APP_URL ?? "").startsWith("https://"),
    path: "/",
    expires: expiresAt,
  });
}

export async function destroySession() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) await getDb().delete(sessions).where(eq(sessions.id, sha256(token)));
  jar.delete(COOKIE);
}

/** Checks email + password. Locks the account for 15 minutes after 5 wrong tries. */
export async function verifyLogin(email: string, password: string): Promise<{ userId: number } | { error: string }> {
  const db = getDb();
  const [u] = await db.select().from(users).where(sql`lower(${users.email}) = ${email.trim().toLowerCase()}`).limit(1);
  const generic = { error: "Email or password is wrong." };
  if (!u || !u.active) {
    dummyHash ??= await bcrypt.hash("not-a-real-password", 12);
    await bcrypt.compare(password, dummyHash); // keep timing the same for unknown emails
    return generic;
  }
  if (u.lockedUntil && u.lockedUntil > new Date()) return { error: `Too many wrong tries. Try again after ${LOCK_MINUTES} minutes.` };
  const ok = await bcrypt.compare(password, u.passwordHash);
  if (!ok) {
    const failed = u.failedLogins + 1;
    await db.update(users).set({
      failedLogins: failed >= MAX_FAILED ? 0 : failed,
      lockedUntil: failed >= MAX_FAILED ? new Date(Date.now() + LOCK_MINUTES * 60000) : null,
    }).where(eq(users.id, u.id));
    return generic;
  }
  await db.update(users).set({ failedLogins: 0, lockedUntil: null, lastLoginAt: new Date() }).where(eq(users.id, u.id));
  await db.insert(auditLog).values({ tenantId: u.tenantId, userId: u.id, action: "login" });
  return { userId: u.id };
}

export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (!token) return null;
  const db = getDb();
  const rows = await db
    .select({ u: users, t: tenants })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .leftJoin(tenants, eq(tenants.id, users.tenantId))
    .where(and(eq(sessions.id, sha256(token)), gt(sessions.expiresAt, new Date())))
    .limit(1);
  const row = rows[0];
  if (!row || !row.u.active) return null;
  return {
    id: row.u.id,
    tenantId: row.u.tenantId,
    email: row.u.email,
    name: row.u.name,
    role: row.u.role as Role,
    tenantName: row.t?.name ?? null,
    licence: licenceState(row.t),
  };
});

/** For pages and actions inside a company. Redirects to login when signed out. */
export async function requireUser(): Promise<CurrentUser & { tenantId: number }> {
  const u = await getCurrentUser();
  if (!u) redirect("/login");
  if (u.role === "superadmin" || u.tenantId == null) redirect("/admin");
  return u as CurrentUser & { tenantId: number };
}

/** For changes. Viewers cannot change data, and an expired licence is read-only. */
export async function requireWriter(): Promise<CurrentUser & { tenantId: number }> {
  const u = await requireUser();
  if (u.role === "viewer") throw new Error("Your role can only view data.");
  if (!u.licence.canWrite) throw new Error(u.licence.message);
  return u;
}

export async function requireOwner() {
  const u = await requireWriter();
  if (u.role !== "owner") throw new Error("Only the company owner can do this.");
  return u;
}

export async function requireSuperAdmin(): Promise<CurrentUser> {
  const u = await getCurrentUser();
  if (!u) redirect("/login");
  if (u.role !== "superadmin") redirect("/dashboard");
  return u;
}

export async function audit(u: { id: number; tenantId: number | null }, action: string, entity?: string, entityId?: number, detail?: string) {
  await getDb().insert(auditLog).values({ tenantId: u.tenantId, userId: u.id, action, entity, entityId, detail: detail?.slice(0, 2000) });
}
