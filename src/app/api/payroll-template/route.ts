import { and, eq } from "drizzle-orm";
import { getCurrentUser, planDenied } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { sites } from "@/lib/db/schema";
import { figuresTemplateXlsx, salaryTemplateXlsx } from "@/lib/services/payroll-import";

export const dynamic = "force-dynamic";

/** GET /api/payroll-template?site=<id>[&kind=salary]: the payroll figures sheet (or the salary sheet) with the employees filled in. */
export async function GET(req: Request) {
  const u = await getCurrentUser();
  if (!u?.tenantId) return new Response("Sign in first", { status: 401 });
  { const deny = planDenied(u, new URL(req.url).searchParams.get("kind") === "salary" ? "payroll" : "payroll-import"); if (deny) return deny; }
  const siteId = Number(new URL(req.url).searchParams.get("site"));
  const db = getDb();
  const [site] = await db.select().from(sites).where(and(eq(sites.tenantId, u.tenantId), eq(sites.id, siteId)));
  if (!site || (u.siteIds && !u.siteIds.includes(site.id))) return new Response("Site not found", { status: 404 });
  const salary = new URL(req.url).searchParams.get("kind") === "salary";
  const body = salary ? await salaryTemplateXlsx(db, u.tenantId, site.id) : await figuresTemplateXlsx(db, u.tenantId, site.id);
  return new Response(new Uint8Array(body), { headers: {
    "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "Content-Disposition": `attachment; filename="${salary ? "salaries" : "payroll-figures"}-${site.siteCode}.xlsx"`, "Cache-Control": "no-store",
  } });
}
