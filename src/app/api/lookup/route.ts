import { getCurrentUser, planDenied, roleDenied } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { lookupWorkers } from "@/lib/services/records";

export const dynamic = "force-dynamic";

/** GET /api/lookup?ref=employees|placements&q=FT-E01  ->  matching workers with their details (Employee ID picker). */
export async function GET(req: Request) {
  const u = await getCurrentUser();
  if (!u?.tenantId) return Response.json({ error: "Sign in first" }, { status: 401 });
  { const deny = planDenied(u, "masters") ?? roleDenied(u, true); if (deny) return deny; }
  const url = new URL(req.url);
  const ref = url.searchParams.get("ref") === "placements" ? "placements" : "employees";
  const q = (url.searchParams.get("q") ?? "").slice(0, 60);
  const rows = await lookupWorkers(getDb(), u.tenantId, ref, q, 15, u.siteIds);
  return Response.json({ rows }, { headers: { "Cache-Control": "no-store" } });
}
