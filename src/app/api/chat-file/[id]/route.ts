import { getCurrentUser, planDenied } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { chatFile } from "@/lib/services/chat";
import { isCompanyAdmin } from "@/lib/roles";

/** A chat attachment: for the company's Super Admins, or the Developer Admin team. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const u = await getCurrentUser();
  if (!u) return new Response("Sign in first.", { status: 401 });
  const deny = planDenied(u);
  if (deny) return deny;
  const dev = u.role === "superadmin";
  if (!dev && (!isCompanyAdmin(u.role) || u.tenantId == null)) return new Response("Only the company's Super Admins can open chat files.", { status: 403 });
  const { id } = await params;
  if (!/^\d+$/.test(id)) return new Response("Not found.", { status: 404 });
  const f = await chatFile(getDb(), Number(id), dev ? null : u.tenantId);
  if (!f) return new Response("Not found.", { status: 404 });
  const inline = f.mime === "application/pdf" || f.mime.startsWith("image/");
  return new Response(Buffer.from(f.data, "base64"), {
    headers: {
      "Content-Type": f.mime, "Content-Length": String(f.size), "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store",
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${f.name.replace(/"/g, "")}"`,
    },
  });
}
