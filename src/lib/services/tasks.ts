/** Finished steps of a month's guide map. Downloads log themselves; sign-off and auditor steps are marked by hand. */
import { and, eq, inArray, sql } from "drizzle-orm";
import type { DB } from "../db";
import { monthTasks, periods } from "../db/schema";

export async function markTask(db: DB, tenantId: number, year: number, month: number, taskKey: string, doneBy?: string | null, note?: string | null, data?: unknown) {
  await db.insert(monthTasks).values({ tenantId, year, month, taskKey, doneBy: doneBy ?? null, note: note ?? null, data: data ?? null })
    .onConflictDoUpdate({
      target: [monthTasks.tenantId, monthTasks.year, monthTasks.month, monthTasks.taskKey],
      set: { doneAt: sql`now()`, doneBy: doneBy ?? null, ...(note != null ? { note } : {}), ...(data != null ? { data } : {}) },
    });
}

export async function unmarkTask(db: DB, tenantId: number, year: number, month: number, taskKey: string) {
  await db.delete(monthTasks).where(and(eq(monthTasks.tenantId, tenantId), eq(monthTasks.year, year), eq(monthTasks.month, month), eq(monthTasks.taskKey, taskKey)));
}

/** Logs a task for every wage month covered by the given periods. */
export async function markTaskForPeriods(db: DB, tenantId: number, periodIds: number[], taskKey: string, doneBy?: string | null) {
  if (!periodIds.length) return;
  const rows = await db.selectDistinct({ year: periods.year, month: periods.month }).from(periods)
    .where(and(eq(periods.tenantId, tenantId), inArray(periods.id, periodIds)));
  for (const r of rows) await markTask(db, tenantId, r.year, r.month, taskKey, doneBy);
}

export async function tasksFor(db: DB, tenantId: number, year: number, month: number) {
  return db.select().from(monthTasks).where(and(eq(monthTasks.tenantId, tenantId), eq(monthTasks.year, year), eq(monthTasks.month, month)));
}
