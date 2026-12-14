import { and, desc, eq, inArray } from "drizzle-orm";
import type { DB } from "../db";
import { periods, sites } from "../db/schema";

/** Parses ?periods=1,2,3 and keeps only this company's months. */
export async function selectedPeriods(db: DB, tenantId: number, raw: string | undefined) {
  const ids = (raw ?? "").split(",").map(Number).filter((n) => Number.isInteger(n) && n > 0).slice(0, 500);
  if (!ids.length) return [];
  return db.select({ p: periods, s: sites }).from(periods).innerJoin(sites, eq(sites.id, periods.siteId))
    .where(and(eq(periods.tenantId, tenantId), inArray(periods.id, ids))).orderBy(desc(periods.year), desc(periods.month), sites.siteCode);
}
