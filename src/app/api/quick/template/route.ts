import { getCurrentUser, planDenied } from "@/lib/auth";
import { quickTemplateCsv, quickTemplateXlsx } from "@/lib/services/quick";

export const dynamic = "force-dynamic";

/** GET /api/quick/template?format=xlsx|csv: the 24-column Quick Generate sheet with two example rows. */
export async function GET(req: Request) {
  const u = await getCurrentUser();
  if (!u?.tenantId) return new Response("Sign in first", { status: 401 });
  { const deny = planDenied(u, "quick"); if (deny) return deny; }
  if (new URL(req.url).searchParams.get("format") === "csv") {
    return new Response(quickTemplateCsv(), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="quick-generate-template.csv"' } });
  }
  return new Response(new Uint8Array(await quickTemplateXlsx()), {
    headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": 'attachment; filename="quick-generate-template.xlsx"' },
  });
}
