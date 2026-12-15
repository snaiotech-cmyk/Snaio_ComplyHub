import { getCurrentUser, planDenied, roleDenied } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { getResource } from "@/lib/resources";
import { roleAllowsResource } from "@/lib/roles";
import { exportCsv, toCsv } from "@/lib/services/records";

export async function GET(req: Request, { params }: { params: Promise<{ resource: string }> }) {
  const u = await getCurrentUser();
  if (!u || !u.tenantId) return new Response("Sign in first", { status: 401 });
  { const deny = planDenied(u, "masters"); if (deny) return deny; }
  const { resource } = await params;
  const res = getResource(resource);
  if (!res) return new Response("Not found", { status: 404 });
  { const deny = roleDenied(u, roleAllowsResource(u.role, res.key)); if (deny) return deny; }
  const template = new URL(req.url).searchParams.get("template") === "1";
  const body = template ? toCsv(res.fields.filter((f) => !f.readOnly).map((f) => f.label), []) : await exportCsv(getDb(), u.tenantId, res, u.siteIds);
  return new Response(body, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${res.key}${template ? "-template" : ""}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
