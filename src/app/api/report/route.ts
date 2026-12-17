import { getCurrentUser, planDenied, roleDenied } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { runReport, toCsv } from "@/lib/services/report-builder";

export const dynamic = "force-dynamic";

/** GET /api/report?ds=payroll&c=code&c=net&site=&from=&to= : the custom report as CSV (limited to the person's sites). */
export async function GET(req: Request) {
  const u = await getCurrentUser();
  if (!u?.tenantId) return new Response("Sign in first", { status: 401 });
  { const deny = planDenied(u, "report-builder") ?? roleDenied(u, true); if (deny) return deny; }
  const q = new URL(req.url).searchParams;
  const r = await runReport(getDb(), u.tenantId, u.siteIds, q.get("ds") ?? "employees", q.getAll("c"), { site: q.get("site") ?? "", from: q.get("from") ?? "", to: q.get("to") ?? "", status: q.get("status") ?? "" }, 50000);
  return new Response(toCsv(r.columns, r.rows), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="report-${r.dataset.key}.csv"`, "Cache-Control": "private, no-store" } });
}
