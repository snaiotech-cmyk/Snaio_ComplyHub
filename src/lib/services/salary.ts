/** Salary templates that start from the CTC: saving the template, and the breakup of a CTC for a site. */
import { and, eq, inArray, isNotNull } from "drizzle-orm";
import type { DB } from "../db";
import { payComponents, placements, salaryTemplates, sites, templateComponents } from "../db/schema";
import { cleanStructure, ctcBreakup, type CtcLine, type CtcStructure } from "../payroll/ctc";
import { SKILLS, STATES } from "../seeds";
import { UserError } from "./monthly";
import { rulesLoader } from "./rules";

/** Earning components a template can use (monthly inputs are typed each month, not part of the salary). */
export async function templateChoices(db: DB, tenantId: number) {
  return (await db.select().from(payComponents).where(and(eq(payComponents.tenantId, tenantId), eq(payComponents.active, true))).orderBy(payComponents.sortOrder))
    .filter((c) => c.type !== "Deduction" && c.calculation !== "Monthly input");
}

export async function getTemplate(db: DB, tenantId: number, id: number) {
  const [t] = await db.select().from(salaryTemplates).where(and(eq(salaryTemplates.tenantId, tenantId), eq(salaryTemplates.id, id)));
  if (!t) return null;
  return { t, lines: await db.select().from(templateComponents).where(and(eq(templateComponents.tenantId, tenantId), eq(templateComponents.templateId, id))) };
}

export interface TemplateInput { name: string; designation: string; structure: unknown; lines: { componentId: number; value: number }[]; active: boolean }

export async function saveCtcTemplate(db: DB, tenantId: number, id: number | null, i: TemplateInput) {
  const name = i.name.trim().slice(0, 120);
  if (!name) throw new UserError("Enter the template's name.");
  const structure = cleanStructure(i.structure);
  if (!structure.basic.value) throw new UserError("Enter the Basic: a percentage of the CTC, or a fixed amount.");
  const pct = (["basic", "da", "hra", "conveyance"] as const).filter((k) => structure[k].on && structure[k].calc === "% of CTC").reduce((s, k) => s + structure[k].value, 0);
  if (pct > 100) throw new UserError("The shares of the CTC add up to more than 100%.");
  const ok = new Map((await templateChoices(db, tenantId)).map((c) => [c.id, c]));
  const lines = i.lines.filter((l) => ok.has(l.componentId));
  return db.transaction(async (tx) => {
    const values = { name, designation: i.designation.trim().slice(0, 120) || null, ctcStructure: structure, active: i.active };
    let tid = id;
    if (tid) {
      const r = await tx.update(salaryTemplates).set(values).where(and(eq(salaryTemplates.tenantId, tenantId), eq(salaryTemplates.id, tid))).returning({ id: salaryTemplates.id });
      if (!r.length) throw new UserError("Salary template not found.");
    } else {
      // the minimum-wage columns are required by the table but not used by a CTC template
      [{ id: tid }] = await tx.insert(salaryTemplates).values({ ...values, tenantId, stateName: STATES[0], schedule: "Other", skill: SKILLS[0] }).returning({ id: salaryTemplates.id });
    }
    await tx.delete(templateComponents).where(and(eq(templateComponents.tenantId, tenantId), eq(templateComponents.templateId, tid)));
    if (lines.length) await tx.insert(templateComponents).values(lines.map((l) => ({ tenantId, templateId: tid!, componentId: l.componentId, value: Math.max(0, l.value) || 0 })));
    return tid;
  });
}

/** PF and ESI rules in force today for a state (a template preview has no site: the first state's rules). */
export async function rulesToday(db: DB, tenantId: number, state?: string | null) {
  const d = new Date();
  return (await rulesLoader(db, tenantId).forState(state || STATES[0], d.getFullYear(), d.getMonth() + 1)).statutory;
}

/** The breakup of a monthly CTC with a saved template, for the site's state. */
export async function breakupFor(db: DB, tenantId: number, templateId: number, ctc: number, siteId?: number | null) {
  const got = await getTemplate(db, tenantId, templateId);
  if (!got?.t.ctcStructure) return null;
  const comps = got.lines.length ? await db.select().from(payComponents).where(and(eq(payComponents.tenantId, tenantId), inArray(payComponents.id, got.lines.map((l) => l.componentId)))) : [];
  const lines: CtcLine[] = got.lines.flatMap((l) => { const c = comps.find((x) => x.id === l.componentId); return c?.active ? [{ name: c.name, calculation: c.calculation, value: l.value || c.defaultValue, excludePf: c.excludePf, inEsi: c.inEsi }] : []; });
  const [site] = siteId ? await db.select({ state: sites.stateName }).from(sites).where(and(eq(sites.tenantId, tenantId), eq(sites.id, siteId))) : [];
  return { ...ctcBreakup(ctc, got.t.ctcStructure as CtcStructure, lines, await rulesToday(db, tenantId, site?.state)), template: got.t.name };
}

/** How many current workers use each template. */
export async function templateUse(db: DB, tenantId: number) {
  const rows = await db.select({ t: placements.salaryTemplateId }).from(placements).where(and(eq(placements.tenantId, tenantId), eq(placements.status, "Active")));
  const m = new Map<number, number>();
  for (const r of rows) if (r.t) m.set(r.t, (m.get(r.t) ?? 0) + 1);
  return m;
}

/** Templates in use that start from the CTC. */
export const ctcTemplateList = (db: DB, tenantId: number) => db.select({ id: salaryTemplates.id, name: salaryTemplates.name }).from(salaryTemplates)
  .where(and(eq(salaryTemplates.tenantId, tenantId), eq(salaryTemplates.active, true), isNotNull(salaryTemplates.ctcStructure))).orderBy(salaryTemplates.name);
