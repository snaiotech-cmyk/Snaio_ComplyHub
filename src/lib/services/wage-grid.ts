/** Minimum wages on one screen: every skill level of one state, zone, schedule and date is entered and saved together. */
import { and, desc, eq } from "drizzle-orm";
import type { DB } from "../db";
import { minimumWages } from "../db/schema";
import { getResource } from "../resources";
import { SKILLS, STATES, ZONES } from "../seeds";
import { UserError } from "./monthly";
import { addNewOptions, parseDate, recheckMinimumWages, saveRecord } from "./records";

export interface WageKey { stateName: string; zone: string; schedule: string; effectiveFrom: string }
export interface WageCell { id: number | null; basic: number; vda: number }
export interface WageGroup extends WageKey { effectiveTo: string | null; sourceNote: string | null; active: boolean; cells: Record<string, WageCell> }

const keyOf = (r: WageKey) => [r.stateName, r.zone, r.schedule, r.effectiveFrom].join("|");

/** Every set of minimum wages, latest first within a state. */
export async function wageGroups(db: DB, tenantId: number): Promise<WageGroup[]> {
  const rows = await db.select().from(minimumWages).where(eq(minimumWages.tenantId, tenantId))
    .orderBy(minimumWages.stateName, minimumWages.schedule, minimumWages.zone, desc(minimumWages.effectiveFrom), minimumWages.id);
  const out = new Map<string, WageGroup>();
  for (const r of rows) {
    const k = keyOf(r);
    if (!out.has(k)) out.set(k, { stateName: r.stateName, zone: r.zone, schedule: r.schedule, effectiveFrom: r.effectiveFrom, effectiveTo: r.effectiveTo, sourceNote: r.sourceNote, active: false, cells: {} });
    const g = out.get(k)!;
    // a later row for the same skill wins, as in the minimum wage check
    if (!g.cells[r.skill] || r.active) g.cells[r.skill] = { id: r.id, basic: r.basicPerMonth, vda: r.vdaPerMonth };
    g.active ||= r.active;
  }
  return [...out.values()];
}

export async function wageGroupOf(db: DB, tenantId: number, rowId: number) {
  const [r] = await db.select().from(minimumWages).where(and(eq(minimumWages.tenantId, tenantId), eq(minimumWages.id, rowId)));
  return r ? (await wageGroups(db, tenantId)).find((g) => keyOf(g) === keyOf(r)) ?? null : null;
}

/** Reads the form: the common fields plus basic_<n> and vda_<n> per skill level (n = its place in SKILLS). */
export async function saveWageGrid(db: DB, tenantId: number, raw: Record<string, string>, central: boolean) {
  const res = getResource("minimum-wages")!;
  const errors: string[] = [];
  const stateName = raw.stateName ?? "", zone = raw.zone || "All Zones";
  if (!(STATES as readonly string[]).includes(stateName)) errors.push("Choose the state.");
  if (!(ZONES as readonly string[]).includes(zone)) errors.push("Choose the zone.");
  const from = parseDate(raw.effectiveFrom ?? ""), to = parseDate(raw.effectiveTo ?? "");
  if (!from || from === "invalid") errors.push("Enter the date the wages apply from.");
  if (to === "invalid" || (to && from && to < from)) errors.push("The end date must be after the start date.");
  if (!raw.schedule || (raw.schedule === "__new" && !raw.schedule__new?.trim())) errors.push("Choose the schedule of employment.");
  const num = (v: string | undefined, label: string) => {
    const n = Number((v ?? "").replace(/,/g, "") || 0);
    if (!Number.isFinite(n) || n < 0) errors.push(`${label}: enter an amount.`);
    return n;
  };
  const cells = SKILLS.map((skill, i) => ({ skill, basic: num(raw[`basic_${i}`], `${skill} basic`), vda: num(raw[`vda_${i}`], `${skill} VDA`) })).filter((c) => c.basic || c.vda);
  if (!cells.length) errors.push("Enter the wages of at least one skill level.");
  if (errors.length) throw new UserError(errors.join("\n"));
  return db.transaction(async (tx) => {
    const t = tx as unknown as DB;
    await addNewOptions(t, tenantId, res, raw);
    const key: WageKey = { stateName, zone, schedule: raw.schedule, effectiveFrom: from! };
    const have = await t.select().from(minimumWages).where(and(eq(minimumWages.tenantId, tenantId), eq(minimumWages.stateName, stateName), eq(minimumWages.zone, zone),
      eq(minimumWages.schedule, key.schedule), eq(minimumWages.effectiveFrom, key.effectiveFrom))).orderBy(desc(minimumWages.active), desc(minimumWages.id));
    const active = raw.active === "on";
    for (const c of cells) {
      const old = have.find((r) => r.skill === c.skill);
      await saveRecord(t, tenantId, res, old?.id ?? null, {
        ...key, skill: c.skill, basicPerMonth: c.basic, vdaPerMonth: c.vda, effectiveTo: to || null, sourceNote: raw.sourceNote?.trim().slice(0, 500) || null, active, ...(central ? { __central: true } : {}),
      }, { skipRecheck: true });
    }
    if (!central) await recheckMinimumWages(t, tenantId);
    return cells.length;
  });
}

/** A saved set of wages as the form's starting values. */
export const gridValues = (g: WageGroup | null) => (g ? { stateName: g.stateName, zone: g.zone, schedule: g.schedule, effectiveFrom: g.effectiveFrom, effectiveTo: g.effectiveTo ?? "", sourceNote: g.sourceNote ?? "", active: g.active, cells: g.cells } : null);
