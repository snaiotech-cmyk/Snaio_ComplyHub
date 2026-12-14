import { and, asc, desc, eq, lte } from "drizzle-orm";
import type { DB } from "../db";
import { ptSlabs, statutoryConfigs, taxConfigs, taxSlabs } from "../db/schema";
import type { PtSlab, StatutoryRule, TaxRule } from "../payroll/engine";
import { SEED_STATUTORY, SEED_TAX_CONFIG } from "../seeds";

export const monthStart = (y: number, m: number) => `${y}-${String(m).padStart(2, "0")}-01`;
export const monthEnd = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
export const parseMonths = (s: string | null | undefined) =>
  (s ?? "").split(/[\s,;]+/).map((x) => Number(x)).filter((n) => n >= 1 && n <= 12);

/** Loads PF/ESI/LWF/PT/TDS rules for one state and month, cached for the run. */
export function rulesLoader(db: DB, tenantId: number) {
  const cache = new Map<string, Promise<{ statutory: StatutoryRule; pt: PtSlab[] }>>();
  let taxP: Promise<TaxRule> | null = null;

  async function loadState(state: string, year: number, month: number) {
    const end = monthEnd(year, month);
    const [cfg] = await db.select().from(statutoryConfigs)
      .where(and(eq(statutoryConfigs.tenantId, tenantId), eq(statutoryConfigs.stateName, state), eq(statutoryConfigs.active, true), lte(statutoryConfigs.effectiveFrom, end)))
      .orderBy(desc(statutoryConfigs.effectiveFrom)).limit(1);
    const d = SEED_STATUTORY[SEED_STATUTORY.length - 1];
    const statutory: StatutoryRule = cfg
      ? {
          epfEmployeePct: cfg.epfEmployeePct, epfEmployerPct: cfg.epfEmployerPct, epfWageCeiling: cfg.epfWageCeiling, epfCeilingApplies: cfg.epfCeilingApplies,
          esiEmployeePct: cfg.esiEmployeePct, esiEmployerPct: cfg.esiEmployerPct, esiWageCeiling: cfg.esiWageCeiling,
          esiDisabilityCeiling: cfg.esiDisabilityCeiling, esiExemptDailyWage: cfg.esiExemptDailyWage,
          lwfEmployee: cfg.lwfEmployee, lwfEmployer: cfg.lwfEmployer, lwfMonths: parseMonths(cfg.lwfMonths),
          maxDeductionPct: cfg.maxDeductionPct || 50, otRateMultiplier: cfg.otRateMultiplier || 2,
        }
      : { ...d, lwfEmployee: 0, lwfEmployer: 0, lwfMonths: [] };
    const slabs = await db.select().from(ptSlabs)
      .where(and(eq(ptSlabs.tenantId, tenantId), eq(ptSlabs.stateName, state), eq(ptSlabs.active, true), lte(ptSlabs.effectiveFrom, end)))
      .orderBy(asc(ptSlabs.fromAmount));
    const pt: PtSlab[] = slabs.map((s) => ({
      basis: s.basis === "Half-yearly" ? "Half-yearly" : "Monthly", fromAmount: s.fromAmount, toAmount: s.toAmount,
      amount: s.amount, febAmount: s.febAmount, months: parseMonths(s.deductionMonths),
    }));
    return { statutory, pt };
  }

  async function loadTax(): Promise<TaxRule> {
    const [cfg] = await db.select().from(taxConfigs).where(and(eq(taxConfigs.tenantId, tenantId), eq(taxConfigs.active, true))).orderBy(desc(taxConfigs.financialYear)).limit(1);
    const c = cfg ?? { ...SEED_TAX_CONFIG };
    const slabs = await db.select().from(taxSlabs)
      .where(and(eq(taxSlabs.tenantId, tenantId), eq(taxSlabs.active, true), eq(taxSlabs.financialYear, c.financialYear)));
    return {
      stdDeductionNew: c.stdDeductionNew, stdDeductionOld: c.stdDeductionOld, rebateLimitNew: c.rebateLimitNew, rebateMaxNew: c.rebateMaxNew,
      rebateLimitOld: c.rebateLimitOld, rebateMaxOld: c.rebateMaxOld, max80C: c.max80C, cessPct: c.cessPct,
      slabs: slabs.map((s) => ({ regime: s.regime === "Old" ? "Old" : "New", fromAmount: s.fromAmount, toAmount: s.toAmount, ratePct: s.ratePct })),
    };
  }

  return {
    forState(state: string, year: number, month: number) {
      const k = `${state}|${year}|${month}`;
      if (!cache.has(k)) cache.set(k, loadState(state, year, month));
      return cache.get(k)!;
    },
    tax() {
      taxP ??= loadTax();
      return taxP;
    },
  };
}
