import { answer, type AssistantContext, type Role } from "@/lib/assistant";
import { getCurrentUser, planDenied } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { approvalCount } from "@/lib/services/approvals";
import { createBug } from "@/lib/services/bugs";
import { currentMonth, monthProgress } from "@/lib/services/maps";
import { portalHome } from "@/lib/services/portal";

export const dynamic = "force-dynamic";

/** POST { q } -> an answer for the signed-in person; POST { bug: { screen, what } } -> raises a bug report. */
export async function POST(req: Request) {
  const u = await getCurrentUser();
  if (!u?.tenantId) return Response.json({ text: "Please sign in first." }, { status: 401 });
  // every plan except Basic; answers follow the plan's features
  { const deny = planDenied(u, "assistant"); if (deny) return deny; }
  const body = (await req.json().catch(() => ({}))) as { q?: string; bug?: { screen?: string; what?: string } };
  const db = getDb();
  if (body.bug) {
    if (u.role === "employee") return Response.json({ text: "Please tell your HR; they report problems to the ComplyHub team." });
    if (!u.licence.canWrite) return Response.json({ text: u.licence.message });
    const what = String(body.bug.what ?? "").trim();
    const screen = String(body.bug.screen ?? "").trim() || "Assistant";
    if (what.length < 5) return Response.json({ text: "Tell me a little more about what went wrong (a sentence is enough)." });
    const bug = await createBug(db, u.tenantId, u.id, { screen: screen.slice(0, 200), steps: `Reported from the assistant on ${screen}`, actual: what.slice(0, 4000), priority: "Medium" });
    return Response.json({ text: `Sent as bug #${bug.id}. The ComplyHub team replies under Report a bug, and you are told when it is fixed.`, links: [{ label: `Bug #${bug.id}`, href: `/bugs/${bug.id}` }] });
  }
  const role = (["owner", "division", "sitehr", "employee"].includes(u.role) ? u.role : "owner") as Role;
  const ctx: AssistantContext = { role, name: u.name, canChatTeam: role === "owner", features: u.features };
  if (role === "employee" && u.employeeId) {
    const h = await portalHome(db, u.tenantId, u.employeeId).catch(() => null);
    if (h) ctx.employee = { checkedIn: h.checkedIn, checkinOn: u.features.includes("mobile-checkin"), lastPayslip: h.slips[0] ? `${h.slips[0].month}/${h.slips[0].year}` : null };
  } else if (u.features.includes("payroll")) {
    const who = { tenantId: u.tenantId, role: u.role, siteIds: u.siteIds };
    const cur = await currentMonth(db, who);
    const p = await monthProgress(db, who, cur.year, cur.month);
    ctx.progress = { label: p.label, done: p.done, total: p.total, pct: p.pct, overdue: p.overdue, next: p.next ? { label: p.next.title, href: p.next.href } : null };
    if (u.features.includes("approvals")) ctx.approvals = await approvalCount(db, { id: u.id, tenantId: u.tenantId, role: u.role, siteIds: u.siteIds, features: u.features });
  }
  const r = answer(String(body.q ?? ""), ctx);
  return Response.json(r);
}
