"use server";
import { and, eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { audit, requireWriter } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { sites } from "@/lib/db/schema";
import { quickDate } from "@/lib/quick";
import { saveSalary } from "@/lib/services/payroll-import";

const enc = encodeURIComponent;

/** Standard: the employee's salary at the company's site, kept with the employee master. */
export async function saveSalaryAction(employeeId: number, fd: FormData) {
  const back = `/employees/${employeeId}?tab=job`;
  let to: string;
  try {
    const u = await requireWriter("payroll");
    const db = getDb();
    const [site] = await db.select({ id: sites.id }).from(sites).where(and(eq(sites.tenantId, u.tenantId), eq(sites.status, "Active"))).limit(1);
    if (!site) throw new Error("Add your site first (Sites › Add a site).");
    const g = (k: string) => String(fd.get(k) ?? "");
    const n = (k: string) => Number(g(k) || 0);
    const doj = quickDate(g("doj"));
    await saveSalary(db, u.tenantId, employeeId, site.id, { designation: g("designation"), doj: doj === "invalid" ? "" : doj, skill: g("skill"), basic: n("basic"), da: n("da"), hra: n("hra"), conveyance: n("conveyance"), special: n("special") });
    await audit(u, "salary-save", "employees", employeeId);
    to = `${back}&ok=${enc("Salary saved.")}`;
  } catch (e) {
    to = `${back}&err=${enc((e as Error).message)}`;
  }
  redirect(to);
}
