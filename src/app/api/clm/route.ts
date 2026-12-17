import { and, eq, inArray } from "drizzle-orm";
import { getCurrentUser, planDenied, roleDenied } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { isScopedRole } from "@/lib/roles";
import { periods } from "@/lib/db/schema";
import { clmSheets } from "@/lib/registers/clm";
import { loadRegRows } from "@/lib/registers/load";
import { safeFile } from "@/lib/registers/model";
import { plainXlsx } from "@/lib/registers/render-xlsx";
import { batchRegRows, getBatch, markBatchEvent } from "@/lib/services/quick";
import { letterheadFrom, loadLetterhead } from "@/lib/services/snapshot";
import { markTaskForPeriods } from "@/lib/services/tasks";

export const dynamic = "force-dynamic";

/** GET /api/clm?periods=1,2,3  or  /api/clm?batch=7  ->  CLM auditor workbook (see docs/CLM_EXPORT.md). */
export async function GET(req: Request) {
  const u = await getCurrentUser();
  if (!u?.tenantId) return new Response("Sign in first", { status: 401 });
  { const deny = planDenied(u, "clm"); if (deny) return deny; }
  const url = new URL(req.url);
  // a Quick Generate batch is company-wide: Site HRs and Division Managers export only their own months
  { const deny = roleDenied(u, !url.searchParams.get("batch") || !isScopedRole(u.role)); if (deny) return deny; }
  const db = getDb();
  let rows;
  let lh = await loadLetterhead(db, u.tenantId);
  let name: string;
  const batch = Number(url.searchParams.get("batch"));
  if (batch) {
    const b = await getBatch(db, u.tenantId, batch);
    if (!b) return new Response("Batch not found", { status: 404 });
    rows = await batchRegRows(db, u.tenantId, batch);
    if (b.company && (b.company as { companyName?: string }).companyName) lh = letterheadFrom(b.company as Record<string, string>, lh.logo);
    name = `clm-quick-${b.name}`;
    await markBatchEvent(db, u.tenantId, batch, "documents");
  } else {
    const raw = (url.searchParams.get("periods") ?? "").split(",").map(Number).filter((n) => Number.isInteger(n) && n > 0).slice(0, 500);
    const ids = raw.length ? (await db.select({ id: periods.id }).from(periods).where(and(eq(periods.tenantId, u.tenantId), inArray(periods.id, raw), u.siteIds ? inArray(periods.siteId, u.siteIds.length ? u.siteIds : [-1]) : undefined))).map((x) => x.id) : [];
    if (!ids.length) return new Response("Choose months first", { status: 400 });
    rows = await loadRegRows(db, u.tenantId, ids);
    name = `clm-${rows[0] ? `${rows[0].year}-${String(rows[0].month).padStart(2, "0")}` : "export"}-${new Set(rows.map((r) => r.site.code)).size}sites`;
    await markTaskForPeriods(db, u.tenantId, ids, "clm-export", u.name);
  }
  if (!rows.length) return new Response("No payroll rows for this selection", { status: 400 });
  const body = await plainXlsx(clmSheets(rows, lh));
  return new Response(new Uint8Array(body), {
    headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="${safeFile(name)}.xlsx"`, "Cache-Control": "no-store" },
  });
}
