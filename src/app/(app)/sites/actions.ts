"use server";
import { and, eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { assertSiteAllowed, audit, requireUser, requireWriter } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { sites } from "@/lib/db/schema";
import { canColourSites } from "@/lib/roles";
import { SITE_COLOR_NAMES } from "@/lib/site-colors";
import { SITE_COOKIE } from "@/lib/site-context";

const cookieOpts = { httpOnly: true, sameSite: "lax" as const, path: "/", secure: (process.env.APP_URL ?? "").startsWith("https://"), maxAge: 60 * 60 * 24 * 30 };

/** Go inside one site: every screen then shows only that site. */
export async function enterSiteAction(siteId: number) {
  const u = await requireUser("masters");
  const [s] = await getDb().select({ id: sites.id }).from(sites).where(and(eq(sites.tenantId, u.tenantId), eq(sites.id, siteId)));
  if (!s || (u.allowedSiteIds && !u.allowedSiteIds.includes(s.id))) redirect("/sites?err=" + encodeURIComponent("Site not found."));
  (await cookies()).set(SITE_COOKIE, String(s.id), cookieOpts);
  redirect("/dashboard");
}

/** Back to the overall view of all (your) sites. */
export async function leaveSiteAction() {
  await requireUser("masters");
  (await cookies()).delete(SITE_COOKIE);
  redirect("/sites");
}

/** Site colour: the Super Admin for any site, a Division Manager for the division's sites. */
export async function siteColourAction(siteId: number, fd: FormData) {
  const u = await requireWriter("masters");
  if (!canColourSites(u.role)) throw new Error("Only the Super Admin or a division manager can change site colours.");
  assertSiteAllowed(u, siteId);
  const c = String(fd.get("color") ?? "");
  const color = (SITE_COLOR_NAMES as string[]).includes(c) ? c : null;
  await getDb().update(sites).set({ color }).where(and(eq(sites.tenantId, u.tenantId), eq(sites.id, siteId)));
  await audit(u, "site-colour", "sites", siteId, color ?? "auto");
  redirect("/sites?ok=" + encodeURIComponent("Site colour saved."));
}
