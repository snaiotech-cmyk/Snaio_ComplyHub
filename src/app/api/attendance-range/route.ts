import { getCurrentUser, planDenied } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { RANGE_KINDS, rangeDays, rangeTemplateXlsx, type RangeKind } from "@/lib/services/attendance-range";

export const dynamic = "force-dynamic";

/** GET /api/attendance-range?site=<id>&kind=day|week|half|month&start=YYYY-MM-DD: the attendance sheet for the period. */
export async function GET(req: Request) {
  const u = await getCurrentUser();
  if (!u?.tenantId) return new Response("Sign in first", { status: 401 });
  { const deny = planDenied(u, "daily-attendance"); if (deny) return deny; }
  const q = new URL(req.url).searchParams;
  const kind = (RANGE_KINDS.find((k) => k.key === q.get("kind"))?.key ?? "month") as RangeKind;
  try {
    const days = rangeDays(kind, q.get("start") ?? "");
    const body = await rangeTemplateXlsx(getDb(), u.tenantId, Number(q.get("site")), days, u.allowedSiteIds);
    return new Response(new Uint8Array(body), { headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="attendance-${days[0]}-to-${days[days.length - 1]}.xlsx"`, "Cache-Control": "no-store",
    } });
  } catch (e) {
    return new Response((e as Error).message, { status: 400 });
  }
}
