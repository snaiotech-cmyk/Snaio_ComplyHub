/**
 * Central masters. The Developer Admin keeps one set of statutory masters (PF/ESI/LWF/bonus rules, PT slabs,
 * leave policies, minimum wages, TDS, holidays, form numbers) in a hidden "platform" tenant.
 * New companies get a copy; "Publish" pushes later changes to every company:
 *   - rows the company has not changed are updated,
 *   - rows the company changed (overridden) are left alone and counted,
 *   - new central rows are added, central rows that were deleted are made inactive.
 * Verified flags travel with the rows, so the expert can verify once, centrally.
 */
import { and, eq, getTableColumns, inArray, ne, sql } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import type { DB } from "../db";
import {
  bankLayouts, formNumbers, holidays, leavePolicies, minimumWages, payComponents, ptSlabs, statutoryConfigs, taxConfigs, taxSlabs, tenants,
} from "../db/schema";

export const PLATFORM_STATUS = "platform";

interface CentralTable { key: string; title: string; table: PgTable; natural: string[]; hasActive: boolean }

/** Published tables, with the columns that identify "the same row" in a company created before central masters existed. */
export const CENTRAL_TABLES: CentralTable[] = [
  { key: "statutory", title: "PF, ESI, LWF and bonus rules", table: statutoryConfigs, natural: ["stateName", "effectiveFrom"], hasActive: true },
  { key: "pt-slabs", title: "Professional tax slabs", table: ptSlabs, natural: ["stateName", "fromAmount", "effectiveFrom"], hasActive: true },
  { key: "leave-policies", title: "Leave policies", table: leavePolicies, natural: ["stateName", "leaveType"], hasActive: true },
  { key: "minimum-wages", title: "Minimum wages", table: minimumWages, natural: ["stateName", "zone", "schedule", "skill", "effectiveFrom"], hasActive: true },
  { key: "tds-settings", title: "TDS settings", table: taxConfigs, natural: ["financialYear"], hasActive: true },
  { key: "tds-slabs", title: "TDS slabs", table: taxSlabs, natural: ["regime", "financialYear", "fromAmount"], hasActive: true },
  { key: "holidays", title: "Holidays", table: holidays, natural: ["stateName", "holidayDate"], hasActive: false },
  { key: "form-numbers", title: "Form numbers per state", table: formNumbers, natural: ["docKey", "stateName"], hasActive: true },
];
/** Copied into a new company but not published afterwards (companies tailor these). */
const COPY_ONLY: PgTable[] = [payComponents, bankLayouts];

const SKIP = new Set(["id", "tenantId", "centralId", "overridden"]);
type Row = Record<string, unknown>;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const cols = (t: PgTable) => getTableColumns(t) as Record<string, any>;
const dataKeys = (t: PgTable) => Object.keys(cols(t)).filter((k) => !SKIP.has(k));
const pick = (r: Row, keys: string[]) => Object.fromEntries(keys.map((k) => [k, r[k]]));
const same = (a: Row, b: Row, keys: string[]) => keys.every((k) => String(a[k] ?? "") === String(b[k] ?? ""));

/** Id of the platform tenant, created and filled with the built-in defaults the first time. */
export async function ensurePlatform(db: DB): Promise<number> {
  const find = async () => (await db.select({ id: tenants.id }).from(tenants).where(eq(tenants.status, PLATFORM_STATUS)).limit(1))[0]?.id;
  const got = await find();
  if (got) return got;
  return db.transaction(async (tx) => {
    const t = tx as unknown as DB;
    await t.execute(sql`select pg_advisory_xact_lock(424242)`); // two first sign-ups at once create it only once
    const again = (await t.select({ id: tenants.id }).from(tenants).where(eq(tenants.status, PLATFORM_STATUS)).limit(1))[0]?.id;
    if (again) return again;
    const [p] = await t.insert(tenants).values({ name: "Central masters", status: PLATFORM_STATUS }).returning();
    const { seedMasters } = await import("../tenant-setup");
    await seedMasters(t, p.id);
    return p.id;
  });
}

export async function platformTenantId(db: DB) {
  return ensurePlatform(db);
}

/** Copies every central master into a new company, linked by central_id. */
export async function copyCentralToCompany(db: DB, platformId: number, tenantId: number) {
  for (const ct of CENTRAL_TABLES) {
    const keys = dataKeys(ct.table);
    const rows = (await db.select().from(ct.table).where(eq(cols(ct.table).tenantId, platformId))) as Row[];
    if (rows.length) await db.insert(ct.table).values(rows.map((r) => ({ ...pick(r, keys), tenantId, centralId: r.id as number, overridden: false })) as never);
  }
  for (const t of COPY_ONLY) {
    const keys = dataKeys(t);
    const rows = (await db.select().from(t).where(eq(cols(t).tenantId, platformId))) as Row[];
    if (rows.length) await db.insert(t).values(rows.map((r) => ({ ...pick(r, keys), tenantId })) as never);
  }
}

export interface PublishCount { table: string; added: number; updated: number; unchanged: number; skipped: number; linked: number; retired: number }

/**
 * Pushes the central masters to companies. dryRun reports what would change without writing.
 * Returns totals per table across the companies.
 */
export async function publishCentral(db: DB, opts: { tenantIds?: number[]; dryRun?: boolean } = {}) {
  const platformId = await ensurePlatform(db);
  const companies = await db.select({ id: tenants.id }).from(tenants)
    .where(and(ne(tenants.status, PLATFORM_STATUS), opts.tenantIds ? inArray(tenants.id, opts.tenantIds) : undefined));
  const totals: PublishCount[] = [];
  for (const ct of CENTRAL_TABLES) {
    const c = cols(ct.table);
    const keys = dataKeys(ct.table);
    const central = (await db.select().from(ct.table).where(eq(c.tenantId, platformId))) as Row[];
    const centralIds = new Set(central.map((r) => r.id as number));
    const sum: PublishCount = { table: ct.title, added: 0, updated: 0, unchanged: 0, skipped: 0, linked: 0, retired: 0 };
    for (const co of companies) {
      const mine = (await db.select().from(ct.table).where(eq(c.tenantId, co.id))) as Row[];
      const byCentral = new Map(mine.filter((r) => r.centralId).map((r) => [r.centralId as number, r]));
      const unlinked = mine.filter((r) => !r.centralId);
      const write = async (fn: () => Promise<unknown>) => { if (!opts.dryRun) await fn(); };
      for (const cr of central) {
        let t = byCentral.get(cr.id as number);
        if (!t) {
          // a company made before central masters: adopt its matching row instead of adding a duplicate
          const i = unlinked.findIndex((u) => same(u, cr, ct.natural));
          if (i >= 0) {
            t = unlinked.splice(i, 1)[0];
            const equal = same(t, cr, keys);
            sum.linked++;
            await write(() => db.update(ct.table).set({ centralId: cr.id, overridden: !equal } as never).where(eq(c.id, t!.id as number)));
            if (!equal) { sum.skipped++; continue; }
            sum.unchanged++;
            continue;
          }
          sum.added++;
          await write(() => db.insert(ct.table).values({ ...pick(cr, keys), tenantId: co.id, centralId: cr.id as number, overridden: false } as never));
          continue;
        }
        if (t.overridden) { sum.skipped++; continue; }
        if (same(t, cr, keys)) { sum.unchanged++; continue; }
        sum.updated++;
        await write(() => db.update(ct.table).set(pick(cr, keys) as never).where(eq(c.id, t!.id as number)));
      }
      // central rows that were deleted: retire the company copies the company did not change
      for (const t of byCentral.values()) {
        if (centralIds.has(t.centralId as number) || t.overridden) continue;
        if (ct.hasActive && t.active === false) continue;
        sum.retired++;
        await write(() => (ct.hasActive
          ? db.update(ct.table).set({ active: false } as never).where(eq(c.id, t.id as number))
          : db.delete(ct.table).where(eq(c.id, t.id as number))));
      }
    }
    totals.push(sum);
  }
  return { companies: companies.length, totals };
}

/** Company rows of a central table, with how many differ from the central version. */
export async function centralStatus(db: DB) {
  const platformId = await ensurePlatform(db);
  const out: { key: string; title: string; rows: number; unverified: number }[] = [];
  for (const ct of CENTRAL_TABLES) {
    const c = cols(ct.table);
    const rows = (await db.select().from(ct.table).where(eq(c.tenantId, platformId))) as Row[];
    out.push({ key: ct.key, title: ct.title, rows: rows.length, unverified: rows.filter((r) => "verified" in r && r.verified === false).length });
  }
  return out;
}
