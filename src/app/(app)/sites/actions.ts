"use server";
import { and, eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { sites } from "@/lib/db/schema";
import { SITE_COOKIE } from "@/lib/site-context";

const cookieOpts = { httpOnly: true, sameSite: "lax" as const, path: "/", secure: (process.env.APP_URL ?? "").startsWith("https://"), maxAge: 60 * 60 * 24 * 30 };

/** Go inside one site: every screen then shows only that site. */
export async function enterSiteAction(siteId: number) {
  const u = await requireUser("masters");
  const [s] = await getDb().select({ id: sites.id }).from(sites).where(and(eq(sites.tenantId, u.tenantId), eq(sites.id, siteId)));
  if (!s) redirect("/sites?err=" + encodeURIComponent("Site not found."));
  (await cookies()).set(SITE_COOKIE, String(s.id), cookieOpts);
  redirect("/dashboard");
}

/** Back to the overall view of all sites. */
export async function leaveSiteAction() {
  await requireUser("masters");
  (await cookies()).delete(SITE_COOKIE);
  redirect("/sites");
}
