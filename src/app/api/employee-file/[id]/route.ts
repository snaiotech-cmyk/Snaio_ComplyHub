import { audit, getCurrentUser, planDenied, roleDenied } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { openFile } from "@/lib/services/employee-files";

/** A document collected from a candidate or employee: for HR of the same company, at their own sites. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const u = await getCurrentUser();
  if (!u || u.tenantId == null) return new Response("Sign in first.", { status: 401 });
  const deny = planDenied(u, "joining") ?? roleDenied(u, u.role !== "employee");
  if (deny) return deny;
  const { id } = await params;
  const f = /^\d{1,9}$/.test(id) ? await openFile(getDb(), u.tenantId, Number(id), u.siteIds) : null;
  if (!f) return new Response("Not found.", { status: 404 });
  await audit(u, "document-open", f.employeeId ? "employees" : "candidates", f.employeeId ?? f.candidateId ?? undefined, f.label);
  const how = new URL(req.url).searchParams.get("download") ? "attachment" : "inline";
  return new Response(Buffer.from(f.data, "base64"), {
    headers: {
      "Content-Type": f.mime, "Content-Length": String(f.size), "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store",
      "Content-Disposition": `${how}; filename="${f.name.replace(/"/g, "")}"`,
    },
  });
}
