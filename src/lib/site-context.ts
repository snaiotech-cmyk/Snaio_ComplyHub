/**
 * The site the user is working in ("inside a site"). The id comes from the signed-in user (auth.ts checks the
 * cookie against the company and the user's own sites); this loads its name and colour for the banner.
 */
import { and, eq } from "drizzle-orm";
import type { DB } from "./db";
import { sites } from "./db/schema";
import { siteColor } from "./site-colors";

export const SITE_COOKIE = "ch_site";

export async function siteForBanner(db: DB, tenantId: number, siteId: number | null) {
  if (siteId == null) return null;
  const [s] = await db.select({ id: sites.id, siteCode: sites.siteCode, siteName: sites.siteName, stateName: sites.stateName, color: sites.color, status: sites.status })
    .from(sites).where(and(eq(sites.tenantId, tenantId), eq(sites.id, siteId)));
  return s ? { ...s, colors: siteColor(s) } : null;
}

export type CurrentSite = NonNullable<Awaited<ReturnType<typeof siteForBanner>>>;
