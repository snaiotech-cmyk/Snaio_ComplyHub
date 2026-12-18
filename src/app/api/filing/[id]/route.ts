import { audit, getCurrentUser, planDenied, roleDenied } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { isScopedRole } from "@/lib/roles";
import { openFiling } from "@/lib/services/filings";

/** A PF or ESI paper: company-wide, so not for a Site HR or Division Manager. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const u = await getCurrentUser();
  if (!u || u.tenantId == null) return new Response("Sign in first.", { status: 401 });
  const deny = planDenied(u, "statutory-files") ?? roleDenied(u, u.role !== "employee" && !isScopedRole(u.role));
  if (deny) return deny;
  const { id } = await params;
  const f = /^\d{1,9}$/.test(id) ? await openFiling(getDb(), u.tenantId, Number(id)) : null;
  if (!f) return new Response("Not found.", { status: 404 });
  await audit(u, "filing-open", "filing_files", f.id);
  return new Response(Buffer.from(f.data, "base64"), {
    headers: { "Content-Type": f.mime, "Content-Length": String(f.size), "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store", "Content-Disposition": `${/pdf|image/.test(f.mime) ? "inline" : "attachment"}; filename="${f.name}"` },
  });
}
