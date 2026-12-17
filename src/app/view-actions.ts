"use server";
/** "View as": the Super Admin looks at a division, a site or an employee; a Division Manager at one of their sites. */
import { and, eq, sql } from "drizzle-orm";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getCurrentUser, VIEW_COOKIE } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { employees } from "@/lib/db/schema";
import { SITE_COOKIE } from "@/lib/site-context";

const back = (m: string) => redirect(`/dashboard?err=${encodeURIComponent(m)}`);

export async function setViewAction(fd: FormData) {
  const u = await getCurrentUser();
  if (!u || u.tenantId == null || (u.realRole !== "owner" && u.realRole !== "division")) redirect("/login");
  let value = String(fd.get("view") ?? "");
  const code = String(fd.get("empCode") ?? "").trim();
  if (code) {
    if (u.realRole !== "owner") back("Only the Super Admin can view an employee's portal.");
    const [e] = await getDb().select({ id: employees.id }).from(employees).where(and(eq(employees.tenantId, u.tenantId), sql`lower(${employees.employeeCode}) = ${code.toLowerCase()}`));
    if (!e) back(`No employee with ID ${code}.`);
    value = `emp:${e!.id}`;
  }
  if (!/^(div|site|emp):\d+$/.test(value)) back("Pick what to view.");
  const jar = await cookies();
  jar.set(VIEW_COOKIE, value, { httpOnly: true, sameSite: "lax", path: "/", secure: (process.env.APP_URL ?? "").startsWith("https://") });
  jar.delete(SITE_COOKIE);
  redirect(value.startsWith("emp:") ? "/me" : "/dashboard");
}

export async function clearViewAction() {
  const jar = await cookies();
  jar.delete(VIEW_COOKIE);
  jar.delete(SITE_COOKIE);
  redirect("/dashboard");
}
