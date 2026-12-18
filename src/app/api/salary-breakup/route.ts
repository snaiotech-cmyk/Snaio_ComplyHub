import { getCurrentUser, planDenied, roleDenied } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { breakupFor } from "@/lib/services/salary";

/** The breakup of a monthly CTC (?template=&ctc=&site=), shown while a salary is assigned. */
export async function GET(req: Request) {
  const u = await getCurrentUser();
  if (!u || u.tenantId == null) return new Response("Sign in first.", { status: 401 });
  const deny = planDenied(u, "payroll") ?? roleDenied(u, u.role !== "employee");
  if (deny) return deny;
  const q = new URL(req.url).searchParams;
  const template = Number(q.get("template")), ctc = Number(q.get("ctc")), site = Number(q.get("site")) || null;
  if (!Number.isInteger(template) || template < 1 || !(ctc > 0 && ctc < 1e8)) return Response.json({ error: "Choose a salary template and enter the CTC." }, { status: 400 });
  const r = await breakupFor(getDb(), u.tenantId, template, ctc, site);
  return r ? Response.json(r, { headers: { "Cache-Control": "no-store" } }) : Response.json({ error: "This template follows the minimum wage, so it needs no CTC." }, { status: 404 });
}
