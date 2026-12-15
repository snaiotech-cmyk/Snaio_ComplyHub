"use server";
import { sql } from "drizzle-orm";
import { redirect } from "next/navigation";
import { createSession, destroySession, getCurrentUser, hashPassword, passwordProblem, verifyLogin } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { createCompany } from "@/lib/tenant-setup";
import { ensurePlans, listPlans } from "@/lib/services/plans";

export type FormState = { error?: string; values?: Record<string, string> };

export async function loginAction(_: FormState, fd: FormData): Promise<FormState> {
  const email = String(fd.get("email") ?? "").trim();
  const password = String(fd.get("password") ?? "");
  if (!email || !password) return { error: "Enter email and password.", values: { email } };
  const r = await verifyLogin(email, password);
  if ("error" in r) return { error: r.error, values: { email } };
  await createSession(r.userId);
  const u = await getCurrentUser();
  redirect(u?.role === "superadmin" ? "/admin" : "/dashboard");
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
  const { user } = await createCompany(db, {
    companyName: v.companyName, ownerName: v.ownerName, ownerEmail: v.email, contactPhone: v.phone, passwordHash: await hashPassword(password),
    planCode: v.plan, billingCycle: v.cycle === "monthly" ? "monthly" : "yearly",
  });
  await createSession(user.id);
  redirect("/dashboard?ok=" + encodeURIComponent("Welcome! Your free month has started. Follow the Getting started steps."));
}

export async function logoutAction() {
  await destroySession();
  redirect("/login");
}
