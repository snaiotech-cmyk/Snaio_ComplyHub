/**
 * The site the user is working in ("inside a site"). Kept in a cookie; checked against the company on every read,
 * so a cookie from another company or a closed site is ignored. Empty = the overall view of all sites.
 */
import { and, eq } from "drizzle-orm";
import { cookies } from "next/headers";
import type { DB } from "./db";
import { sites } from "./db/schema";
import { siteColor } from "./site-colors";

export const SITE_COOKIE = "ch_site";

export async function currentSite(db: DB, tenantId: number) {
  const raw = (await cookies()).get(SITE_COOKIE)?.value;
  const id = Number(raw);
  if (!raw || !Number.isInteger(id) || id <= 0) return null;
  const [s] = await db.select({ id: sites.id, siteCode: sites.siteCode, siteName: sites.siteName, stateName: sites.stateName, color: sites.color, status: sites.status })
    .from(sites).where(and(eq(sites.tenantId, tenantId), eq(sites.id, id)));
  return s ? { ...s, colors: siteColor(s) } : null;
}

export type CurrentSite = NonNullable<Awaited<ReturnType<typeof currentSite>>>;
