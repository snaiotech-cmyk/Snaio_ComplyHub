import { and, eq, lte, or, gte, isNull } from "drizzle-orm";
import { getCurrentUser, planDenied } from "@/lib/auth";
import { attendanceTemplateCsv } from "@/lib/attendance";
import { getDb } from "@/lib/db";
import { employees, placements, sites } from "@/lib/db/schema";
import { MONTHS } from "@/lib/seeds";
import { monthEnd, monthStart } from "@/lib/services/rules";

/** Attendance CSV pre-filled with every worker placed in the month, ready for HR to fill the day totals. */
export async function GET(req: Request) {
  const u = await getCurrentUser();
  if (!u?.tenantId) return new Response("Sign in first", { status: 401 });
  { const deny = planDenied(u, "payroll"); if (deny) return deny; }
  const ym = new URL(req.url).searchParams.get("month") ?? "";
  const m = ym.match(/^(\d{4})-(\d{2})$/);
  if (!m) return new Response("month=YYYY-MM needed", { status: 400 });
  const y = Number(m[1]), mo = Number(m[2]);
  const rows = await getDb().select({ site: sites.siteCode, emp: employees.employeeCode }).from(placements)
    .innerJoin(sites, eq(sites.id, placements.siteId)).innerJoin(employees, eq(employees.id, placements.employeeId))
    .where(and(eq(placements.tenantId, u.tenantId), lte(placements.dateOfJoining, monthEnd(y, mo)), or(isNull(placements.dateOfExit), gte(placements.dateOfExit, monthStart(y, mo)))))
    .orderBy(sites.siteCode, employees.employeeCode);
  const csv = attendanceTemplateCsv(rows.map((r) => ({ siteCode: r.site, month: MONTHS[mo - 1], year: y, employeeCode: r.emp })));
  return new Response(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="attendance-${ym}.csv"`, "Cache-Control": "no-store" } });
}
