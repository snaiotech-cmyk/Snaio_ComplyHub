import { and, desc, eq, inArray } from "drizzle-orm";
import type { DB } from "../db";
import { periods, sites } from "../db/schema";
import type { SiteIds } from "./records";

/** Parses ?periods=1,2,3 and keeps only this company's months (and only the user's sites when given). */
export async function selectedPeriods(db: DB, tenantId: number, raw: string | undefined, siteIds?: SiteIds) {
  const ids = (raw ?? "").split(",").map(Number).filter((n) => Number.isInteger(n) && n > 0).slice(0, 500);
  if (!ids.length || (Array.isArray(siteIds) && !siteIds.length)) return [];
  return db.select({ p: periods, s: sites }).from(periods).innerJoin(sites, eq(sites.id, periods.siteId))
    .where(and(eq(periods.tenantId, tenantId), inArray(periods.id, ids), Array.isArray(siteIds) ? inArray(periods.siteId, siteIds) : undefined))
    .orderBy(desc(periods.year), desc(periods.month), sites.siteCode);
}
