"use server";
import { eq, sql } from "drizzle-orm";
import { redirect } from "next/navigation";
import {
  clearOtpTicket, createSession, destroySession, getCurrentUser, hashPassword, homeFor, otpTicket, passwordProblem, setOtpTicket, verifyLogin,
} from "@/lib/auth";
import { getDb } from "@/lib/db";
import { auditLog, users } from "@/lib/db/schema";
import { createCompany } from "@/lib/tenant-setup";
import { ensurePlans, listPlans } from "@/lib/services/plans";
import { checkOtp, issueOtp, markVerified, resetPassword, ticketOwner, type OtpPurpose } from "@/lib/services/otp";
import { notifyDevelopers } from "@/lib/services/notify";

export type FormState = { error?: string; ok?: string; values?: Record<string, string> };

const home = async () => {
  const u = await getCurrentUser();
  return homeFor(u?.role);
};

/** Sends a first-sign-in code and moves to the code page. */
async function startVerify(userId: number): Promise<FormState | never> {
  try {
    const { ticket } = await issueOtp(getDb(), userId, "verify");
    await setOtpTicket(ticket);
  } catch (e) {
    return { error: (e as Error).message };
  }
  redirect("/verify");
}

export async function loginAction(_: FormState, fd: FormData): Promise<FormState> {
  const email = String(fd.get("email") ?? "").trim();
  const password = String(fd.get("password") ?? "");
  if (!email || !password) return { error: "Enter email and password.", values: { email } };
  const r = await verifyLogin(email, password);
  if ("error" in r) return { error: r.error, values: { email } };
  if (!r.verified) {
    const s = await startVerify(r.userId);
    return { ...s, values: { email } };
  }
  await createSession(r.userId);
  redirect(await home());
}

export async function signupAction(_: FormState, fd: FormData): Promise<FormState> {
  if ((process.env.ALLOW_SIGNUP ?? "true") !== "true") return { error: "Sign-up is closed. Contact us for an account." };
  const v = {
    companyName: String(fd.get("companyName") ?? "").trim(),
    ownerName: String(fd.get("ownerName") ?? "").trim(),
    email: String(fd.get("email") ?? "").trim().toLowerCase(),
    phone: String(fd.get("phone") ?? "").trim(),
    plan: String(fd.get("plan") ?? "standard"),
    cycle: String(fd.get("cycle") ?? "yearly"),
  };
  const password = String(fd.get("password") ?? "");
  if (v.companyName.length < 3 || v.ownerName.length < 2) return { error: "Enter your company name and your name.", values: v };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email)) return { error: "Enter a valid email.", values: v };
  const pw = passwordProblem(password);
  if (pw) return { error: pw, values: v };
  if (password !== String(fd.get("password2") ?? "")) return { error: "The two passwords do not match.", values: v };
  const db = getDb();
  await ensurePlans(db);
  const offered = await listPlans(db, { activeOnly: true, publicOnly: true });
  if (!offered.some((p) => p.code === v.plan)) return { error: "Pick a plan.", values: v };
  const [exists] = await db.select({ id: users.id }).from(users).where(sql`lower(${users.email}) = ${v.email}`);
  if (exists) return { error: "An account with this email already exists. Sign in instead.", values: v };
  const { tenant, user } = await createCompany(db, {
    companyName: v.companyName, ownerName: v.ownerName, ownerEmail: v.email, contactPhone: v.phone, passwordHash: await hashPassword(password),
    planCode: v.plan, billingCycle: v.cycle === "monthly" ? "monthly" : "yearly",
  });
  // the new user's code and the note to the Developer Admin team go out together
  const [, state] = await Promise.all([
    notifyDevelopers(db, { kind: "system", title: `New sign-up: ${v.companyName}`, body: `${v.ownerName}, plan ${v.plan}, ${v.cycle}. Free month started.`, link: `/admin/tenants/${tenant.id}` }, { tenantId: tenant.id }),
    startVerify(user.id),
  ]);
  return state;
}

/** The code from the email: first sign-in check. */
export async function verifyAction(_: FormState, fd: FormData): Promise<FormState> {
  const db = getDb();
  let userId: number;
  try {
    userId = await checkOtp(db, await otpTicket(), "verify", String(fd.get("code") ?? ""));
  } catch (e) {
    return { error: (e as Error).message };
  }
  await markVerified(db, userId);
  await db.insert(auditLog).values({ tenantId: (await db.select({ t: users.tenantId }).from(users).where(eq(users.id, userId)))[0]?.t ?? null, userId, action: "email-verified" });
  await clearOtpTicket();
  await createSession(userId);
  redirect((await home()) + "?ok=" + encodeURIComponent("Email confirmed. Welcome!"));
}

/** "Send a new code" on the verify or reset page. */
export async function resendAction(purpose: OtpPurpose): Promise<FormState> {
  const db = getDb();
  const userId = await ticketOwner(db, await otpTicket(), purpose);
  if (userId == null) return { ok: "If the email has an account, a new code is on its way." };
  try {
    const { ticket } = await issueOtp(db, userId, purpose);
    await setOtpTicket(ticket);
  } catch (e) {
    return { error: (e as Error).message };
  }
  return { ok: "A new code is on its way. Only the newest code works." };
}

/** Forgot password: always the same answer, so it does not tell which emails have an account. */
export async function forgotAction(_: FormState, fd: FormData): Promise<FormState> {
  const email = String(fd.get("email") ?? "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "Enter your email.", values: { email } };
  const db = getDb();
  const [u] = await db.select({ id: users.id, active: users.active }).from(users).where(sql`lower(${users.email}) = ${email}`);
  try {
    const { ticket } = await issueOtp(db, u?.active ? u.id : null, "reset");
    await setOtpTicket(ticket);
  } catch (e) {
    return { error: (e as Error).message, values: { email } };
  }
  redirect("/reset");
}

export async function resetAction(_: FormState, fd: FormData): Promise<FormState> {
  const password = String(fd.get("password") ?? "");
  const p = passwordProblem(password);
  if (p) return { error: p };
  if (password !== String(fd.get("password2") ?? "")) return { error: "The two passwords do not match." };
  const db = getDb();
  let userId: number;
  try {
    userId = await checkOtp(db, await otpTicket(), "reset", String(fd.get("code") ?? ""));
  } catch (e) {
    return { error: (e as Error).message };
  }
  await resetPassword(db, userId, await hashPassword(password));
  await db.insert(auditLog).values({ tenantId: (await db.select({ t: users.tenantId }).from(users).where(eq(users.id, userId)))[0]?.t ?? null, userId, action: "password-reset" });
  await clearOtpTicket();
  redirect("/login?ok=" + encodeURIComponent("Password changed. Sign in with the new password."));
}

export async function logoutAction() {
  await destroySession();
  redirect("/login");
}
