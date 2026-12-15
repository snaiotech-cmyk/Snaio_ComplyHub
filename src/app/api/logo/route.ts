/** The signed-in company's logo, for the banner at the top of every screen. Every plan has it. */
import { and, eq } from "drizzle-orm";
import { getCurrentUser, planDenied } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { companyLogos, companyProfile } from "@/lib/db/schema";

export async function GET() {
  const u = await getCurrentUser();
  if (!u?.tenantId) return new Response("Sign in first", { status: 401 });
  { const deny = planDenied(u); if (deny) return deny; } // no feature needed: the logo is part of every plan
  const db = getDb();
  const [c] = await db.select({ logoId: companyProfile.logoId }).from(companyProfile).where(eq(companyProfile.tenantId, u.tenantId));
  if (!c?.logoId) return new Response("No logo", { status: 404 });
  const [l] = await db.select().from(companyLogos).where(and(eq(companyLogos.tenantId, u.tenantId), eq(companyLogos.id, c.logoId)));
  if (!l) return new Response("No logo", { status: 404 });
  return new Response(new Uint8Array(Buffer.from(l.data, "base64")), {
    headers: { "Content-Type": l.mime, "Cache-Control": "private, max-age=300", ETag: `"logo-${l.id}"` },
  });
}
