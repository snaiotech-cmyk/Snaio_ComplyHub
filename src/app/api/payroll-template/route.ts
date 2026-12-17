import { and, eq } from "drizzle-orm";
import { getCurrentUser, planDenied } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { sites } from "@/lib/db/schema";
import { figuresTemplateXlsx } from "@/lib/services/payroll-import";

export const dynamic = "force-dynamic";

/** GET /api/payroll-template?site=<id>: the payroll figures sheet with the site's employees filled in. */
export async function GET(req: Request) {
  const u = await getCurrentUser();
  if (!u?.tenantId) return new Response("Sign in first", { status: 401 });
  { const deny = planDenied(u, "payroll-import"); if (deny) return deny; }
  const siteId = Number(new URL(req.url).searchParams.get("site"));
  const db = getDb();
  const [site] = await db.select().from(sites).where(and(eq(sites.tenantId, u.tenantId), eq(sites.id, siteId)));
  if (!site || (u.siteIds && !u.siteIds.includes(site.id))) return new Response("Site not found", { status: 404 });
  const body = await figuresTemplateXlsx(db, u.tenantId, site.id);
  return new Response(new Uint8Array(body), { headers: {
    "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "Content-Disposition": `attachment; filename="payroll-figures-${site.siteCode}.xlsx"`, "Cache-Control": "no-store",
  } });
}
