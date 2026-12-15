/**
 * Email one-time codes: used only to check a new user's email at the first sign-in (verify) and for a
 * forgotten password (reset). Every other sign-in is email + password.
 *
 * A code is 6 digits, lasts 10 minutes, allows 5 tries and only its hash is stored. The browser holds a random
 * ticket (cookie) that names the code being entered, so the code alone is useless without the browser that asked.
 * A new code can be asked for once a minute.
 */
import crypto from "node:crypto";
import { and, desc, eq, gt, isNull, sql } from "drizzle-orm";
import type { DB } from "../db";
import { otpCodes, sessions, users } from "../db/schema";
import { PRODUCT } from "../format";
import { sendMail } from "./mail";
import { UserError } from "./monthly";

export type OtpPurpose = "verify" | "reset";
export const OTP_MINUTES = 10;
export const OTP_TRIES = 5;
export const OTP_RESEND_SECONDS = 60;

const sha = (s: string) => crypto.createHash("sha256").update(s).digest("hex");
const newCode = () => String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");

/**
 * Makes a code for the user and emails it. Returns the browser ticket.
 * userId null (unknown email on "forgot password"): a ticket that never matches, so the page looks the same.
 */
export async function issueOtp(db: DB, userId: number | null, purpose: OtpPurpose, now = new Date()): Promise<{ ticket: string; code?: string }> {
  const ticket = crypto.randomBytes(24).toString("base64url");
  if (userId == null) return { ticket };
  const [last] = await db.select({ at: otpCodes.createdAt }).from(otpCodes)
    .where(and(eq(otpCodes.userId, userId), eq(otpCodes.purpose, purpose))).orderBy(desc(otpCodes.id)).limit(1);
  if (last && now.getTime() - last.at.getTime() < OTP_RESEND_SECONDS * 1000) {
    throw new UserError(`A code was sent less than a minute ago. Check your inbox (and spam), or try again in a minute.`);
  }
  const [u] = await db.select().from(users).where(eq(users.id, userId));
  if (!u) return { ticket };
  // only the newest code of a kind works
  await db.update(otpCodes).set({ usedAt: now }).where(and(eq(otpCodes.userId, userId), eq(otpCodes.purpose, purpose), isNull(otpCodes.usedAt)));
  const code = newCode();
  await db.insert(otpCodes).values({ userId, purpose, codeHash: sha(`${userId}:${code}`), ticketHash: sha(ticket), expiresAt: new Date(now.getTime() + OTP_MINUTES * 60000), createdAt: now });
  const what = purpose === "verify" ? "confirm your email and finish signing in" : "set a new password";
  await sendMail(db, {
    to: u.email, tenantId: u.tenantId, secret: true,
    subject: `${PRODUCT} code: ${code}`,
    text: `Your ${PRODUCT} code is ${code}\n\nEnter it to ${what}. It works for ${OTP_MINUTES} minutes.\nIf you did not ask for it, ignore this email; your account stays as it is.\n`,
  });
  return { ticket, code };
}

/** The user a ticket belongs to (for the code page), if it is still usable. */
export async function ticketUser(db: DB, ticket: string, purpose: OtpPurpose, now = new Date()) {
  if (!ticket) return null;
  const [r] = await db.select({ o: otpCodes, email: users.email }).from(otpCodes).innerJoin(users, eq(users.id, otpCodes.userId))
    .where(and(eq(otpCodes.ticketHash, sha(ticket)), eq(otpCodes.purpose, purpose), isNull(otpCodes.usedAt), gt(otpCodes.expiresAt, now)));
  return r ? { userId: r.o.userId!, email: r.email } : null;
}

/** Who asked for a ticket's code, even when it has expired or was used (for "send a new code"). */
export async function ticketOwner(db: DB, ticket: string, purpose: OtpPurpose) {
  if (!ticket) return null;
  const [o] = await db.select({ userId: otpCodes.userId }).from(otpCodes).where(and(eq(otpCodes.ticketHash, sha(ticket)), eq(otpCodes.purpose, purpose)));
  return o?.userId ?? null;
}

/** Checks a code. Returns the user id, or throws a message to show. Used codes and too many tries stop it. */
export async function checkOtp(db: DB, ticket: string, purpose: OtpPurpose, code: string, now = new Date()): Promise<number> {
  const wrong = "The code is wrong or has expired. Check the latest email, or ask for a new code.";
  const [o] = ticket ? await db.select().from(otpCodes).where(and(eq(otpCodes.ticketHash, sha(ticket)), eq(otpCodes.purpose, purpose))) : [];
  if (!o || !o.userId || o.usedAt || o.expiresAt <= now) throw new UserError(wrong);
  if (o.attempts >= OTP_TRIES) throw new UserError("Too many wrong tries. Ask for a new code.");
  const ok = crypto.timingSafeEqual(Buffer.from(sha(`${o.userId}:${code.trim()}`)), Buffer.from(o.codeHash));
  if (!ok) {
    await db.update(otpCodes).set({ attempts: sql`${otpCodes.attempts} + 1` }).where(eq(otpCodes.id, o.id));
    throw new UserError(o.attempts + 1 >= OTP_TRIES ? "Too many wrong tries. Ask for a new code." : wrong);
  }
  await db.update(otpCodes).set({ usedAt: now }).where(eq(otpCodes.id, o.id));
  return o.userId;
}

/** After a good verify code: the email is proven. */
export async function markVerified(db: DB, userId: number) {
  await db.update(users).set({ emailVerifiedAt: new Date() }).where(eq(users.id, userId));
}

/** After a good reset code: new password, email proven, lock cleared, every old session ended. */
export async function resetPassword(db: DB, userId: number, passwordHash: string) {
  await db.update(users).set({ passwordHash, emailVerifiedAt: new Date(), failedLogins: 0, lockedUntil: null }).where(eq(users.id, userId));
  await db.delete(sessions).where(eq(sessions.userId, userId));
}
