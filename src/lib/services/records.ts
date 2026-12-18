/** Generic list / save / delete / CSV import for the screens defined in resources.ts. */
import { and, asc, desc, eq, ilike, inArray, lte, or, sql, type SQL } from "drizzle-orm";
import Papa from "papaparse";
import type { DB } from "../db";
import {
  accidentReports, advances, clients, employees, leaveBalances, maternityRecords, minimumWages, monthlyInputs, payComponents, periods, placements, salaryTemplates, sites, departments, leaveTypes, designations, schedules,
} from "../db/schema";
import { maternityEnd, type MaternityLeave } from "../maternity";
import { r2 } from "../payroll/round";
import { NEW_OPTION, type FieldDef, type RefKey, type ResourceDef } from "../resources";
import { MONTHS } from "../seeds";
import { assertAdvanceEditable, assertDateOpenForPlacement, assertPeriodOpen } from "./locks";
import { UserError } from "./monthly";
import { pickMinimumWage } from "./rules";

export type Row = Record<string, unknown> & { id: number };
export interface RefOption { id: number; label: string; code: string }

/** Sites a request is limited to: null = every site, [] = none. */
export type SiteIds = number[] | null | undefined;
const scoped = (siteIds: SiteIds): siteIds is number[] => Array.isArray(siteIds);
const idList = (ids: number[]) => (ids.length ? sql.join(ids.map((i) => sql`${i}`), sql`, `) : sql`null`);

/**
 * Condition that keeps a resource's rows to the given sites. Masters without a site (minimum wages, rules)
 * get none: scoped roles cannot open them at all (lib/roles.ts).
 */
export function siteCondition(resKey: string, siteIds: SiteIds): SQL | undefined {
  if (!scoped(siteIds)) return undefined;
  const ids = idList(siteIds);
  const placementsAt = sql`(select ${placements.id} from ${placements} where ${placements.siteId} in (${ids}))`;
  switch (resKey) {
    case "sites": return sql`${sites.id} in (${ids})`;
    case "clients": return sql`${clients.id} in (select ${sites.clientId} from ${sites} where ${sites.id} in (${ids}))`;
    case "placements": return sql`${placements.siteId} in (${ids})`;
    case "employees": return sql`${employees.id} in (select ${placements.employeeId} from ${placements} where ${placements.siteId} in (${ids}))`;
    case "monthly-inputs": return sql`${monthlyInputs.periodId} in (select ${periods.id} from ${periods} where ${periods.siteId} in (${ids}))`;
    case "advances": return sql`${advances.placementId} in ${placementsAt}`;
    case "accidents": return sql`${accidentReports.placementId} in ${placementsAt}`;
    case "maternity": return sql`${maternityRecords.placementId} in ${placementsAt}`;
    case "leave-balances": return sql`${leaveBalances.employeeId} in (select ${placements.employeeId} from ${placements} where ${placements.siteId} in (${ids}))`;
    default: return sql`false`;
  }
}

/** Refuses a worker (placement) outside the user's sites. */
export async function assertPlacementInSites(db: DB, tenantId: number, placementId: number, siteIds: SiteIds) {
  if (!scoped(siteIds)) return;
  const [p] = await db.select({ s: placements.siteId }).from(placements).where(and(eq(placements.tenantId, tenantId), eq(placements.id, placementId)));
  if (!p || !siteIds.includes(p.s)) throw new UserError("That worker is not at one of your sites.");
}

/** Refuses a change whose new values point at a site outside the user's sites. */
async function assertValuesInSites(db: DB, tenantId: number, resKey: string, v: Record<string, unknown>, siteIds: SiteIds, isNew: boolean) {
  if (!scoped(siteIds)) return;
  const deny = () => { throw new UserError("That worker, site or month is not one of your sites."); };
  const placementSite = async (pid: unknown) => {
    const [p] = await db.select({ s: placements.siteId }).from(placements).where(and(eq(placements.tenantId, tenantId), eq(placements.id, Number(pid))));
    return p?.s;
  };
  switch (resKey) {
    case "placements": if (!siteIds.includes(Number(v.siteId))) deny(); break;
    case "monthly-inputs": {
      const [p] = await db.select({ s: periods.siteId }).from(periods).where(and(eq(periods.tenantId, tenantId), eq(periods.id, Number(v.periodId))));
      if (!p || !siteIds.includes(p.s)) deny();
      if (v.placementId != null && !siteIds.includes((await placementSite(v.placementId)) ?? -1)) deny();
      break;
    }
    case "advances": case "accidents": case "maternity":
      if (!siteIds.includes((await placementSite(v.placementId)) ?? -1)) deny();
      break;
    case "leave-balances": {
      const [hit] = await db.select({ id: placements.id }).from(placements)
        .where(and(eq(placements.tenantId, tenantId), eq(placements.employeeId, Number(v.employeeId)), inArray(placements.siteId, siteIds.length ? siteIds : [-1]))).limit(1);
      if (!hit) deny();
      break;
    }
    case "employees":
      // a site HR adds people through New joining, which places them at the site
      if (isNew) throw new UserError("Add new people through New joining, so they are placed at your site.");
      break;
    default: deny();
  }
}

// ---------------------------------------------------------------- lookups
/** Options for a reference field. Pass ids to fetch only those (list labels, the Employee ID picker). */
export async function refOptions(db: DB, tenantId: number, ref: RefKey, ids?: number[], siteIds?: SiteIds): Promise<RefOption[]> {
  if (ids && !ids.length) return [];
  const only = <T>(c: T) => (ids ? inArray(c as never, ids) : undefined);
  switch (ref) {
    case "clients":
      return (await db.select().from(clients).where(and(eq(clients.tenantId, tenantId), only(clients.id), siteCondition("clients", siteIds))).orderBy(clients.clientCode))
        .map((c) => ({ id: c.id, code: c.clientCode, label: `${c.clientName} (${c.clientCode})` }));
    case "sites":
      return (await db.select().from(sites).where(and(eq(sites.tenantId, tenantId), only(sites.id), siteCondition("sites", siteIds))).orderBy(sites.siteCode))
        .map((s) => ({ id: s.id, code: s.siteCode, label: `${s.siteName} (${s.siteCode})` }));
    case "employees":
      return (await db.select({ id: employees.id, code: employees.employeeCode, name: employees.name }).from(employees)
        .where(and(eq(employees.tenantId, tenantId), only(employees.id), siteCondition("employees", siteIds))).orderBy(employees.employeeCode))
        .map((e) => ({ id: e.id, code: e.code, label: `${e.code} - ${e.name}` }));
    case "salaryTemplates":
      return (await db.select().from(salaryTemplates).where(and(eq(salaryTemplates.tenantId, tenantId), only(salaryTemplates.id))).orderBy(salaryTemplates.name))
        .map((t) => ({ id: t.id, code: t.name, label: t.name }));
    case "payComponents":
      return (await db.select().from(payComponents).where(and(eq(payComponents.tenantId, tenantId), only(payComponents.id))).orderBy(payComponents.sortOrder))
        .map((c) => ({ id: c.id, code: c.code, label: `${c.name} (${c.code})` }));
    case "placements":
      return (await db.select({ id: placements.id, code: employees.employeeCode, name: employees.name, site: sites.siteCode, des: placements.designation, st: placements.status })
        .from(placements).innerJoin(employees, eq(employees.id, placements.employeeId)).innerJoin(sites, eq(sites.id, placements.siteId))
        .where(and(eq(placements.tenantId, tenantId), only(placements.id), siteCondition("placements", siteIds))).orderBy(employees.employeeCode))
        .map((p) => ({ id: p.id, code: p.code, label: `${p.name} (${p.code}) | ${p.site} | ${p.des}${p.st === "Active" ? "" : " | ended"}` }));
    case "departments":
      return (await db.select().from(departments).where(and(eq(departments.tenantId, tenantId), only(departments.id))).orderBy(departments.name))
        .map((d) => ({ id: d.id, code: d.code ?? d.name, label: d.name }));
    case "designations":
      return (await db.select().from(designations).where(and(eq(designations.tenantId, tenantId), only(designations.id), eq(designations.active, true))).orderBy(designations.name))
        .map((d) => ({ id: d.id, code: d.name, label: d.name }));
    case "schedules": {
      // the master, plus names already used by minimum wages (for example just published centrally)
      const own = await db.select().from(schedules).where(and(eq(schedules.tenantId, tenantId), only(schedules.id), ids ? undefined : eq(schedules.active, true))).orderBy(schedules.name);
      const used = ids ? [] : await db.selectDistinct({ n: minimumWages.schedule }).from(minimumWages).where(and(eq(minimumWages.tenantId, tenantId), eq(minimumWages.active, true)));
      const names = [...new Set([...own.map((x) => x.name), ...used.map((x) => x.n)])];
      return names.map((n, i) => ({ id: own.find((x) => x.name === n)?.id ?? -1 - i, code: n, label: n }));
    }
    case "leaveTypes":
      return (await db.select().from(leaveTypes).where(and(eq(leaveTypes.tenantId, tenantId), only(leaveTypes.id), eq(leaveTypes.active, true))).orderBy(leaveTypes.code))
        .map((l) => ({ id: l.id, code: l.code, label: `${l.code} · ${l.name}` }));
    case "periods":
      return (await db.select({ id: periods.id, y: periods.year, m: periods.month, site: sites.siteCode, st: periods.status })
        .from(periods).innerJoin(sites, eq(sites.id, periods.siteId)).where(and(eq(periods.tenantId, tenantId), only(periods.id), scoped(siteIds) ? inArray(periods.siteId, siteIds.length ? siteIds : [-1]) : undefined))
        .orderBy(desc(periods.year), desc(periods.month), sites.siteCode).limit(500))
        .map((p) => ({ id: p.id, code: `${p.site}-${p.y}-${p.m}`, label: `${MONTHS[p.m - 1].slice(0, 3)}-${p.y} (${p.site})${p.st === "Locked" || p.st === "Approved" ? ` ${p.st.toLowerCase()}` : ""}` }));
  }
}

/** Reference fields searched by Employee ID instead of a long drop-down (thousands of workers). */
export const PICKER_REFS: RefKey[] = ["employees", "placements"];

/**
 * Options for forms and list pages. Employees and placements are not loaded in full: only the ids
 * shown (list page) or the current value (form); the form searches the rest by Employee ID.
 */
export async function loadRefsFor(db: DB, tenantId: number, res: ResourceDef, rows: Record<string, unknown>[], siteIds?: SiteIds) {
  const refs: Partial<Record<RefKey, RefOption[]>> = {};
  for (const f of res.fields) {
    for (const k of [f.optionsRef, f.suggestRef]) if (k && !refs[k]) refs[k] = await refOptions(db, tenantId, k, undefined, siteIds);
    if (!f.ref) continue;
    if (PICKER_REFS.includes(f.ref)) {
      const ids = [...new Set(rows.map((r) => Number(r[f.name])).filter((n) => n > 0))];
      const got = await refOptions(db, tenantId, f.ref, ids, siteIds);
      refs[f.ref] = [...(refs[f.ref] ?? []), ...got.filter((g) => !(refs[f.ref!] ?? []).some((x) => x.id === g.id))];
    } else if (!refs[f.ref]) refs[f.ref] = await refOptions(db, tenantId, f.ref, undefined, siteIds);
  }
  return refs;
}

export interface WorkerLookup {
  id: number; code: string; label: string;
  name: string; father: string; gender: string; dob: string; uan: string; esiNo: string; status: string;
  site?: string; siteName?: string; state?: string; designation?: string; doj?: string; doe?: string;
}

/**
 * Employee ID search for the picker: exact ID first, then IDs starting with the text, then names containing it.
 * ref "placements" returns one line per placement (active first).
 */
export async function lookupWorkers(db: DB, tenantId: number, ref: "employees" | "placements", q: string, limit = 15, siteIds?: SiteIds): Promise<WorkerLookup[]> {
  const v = q.trim().replace(/[%_]/g, "");
  if (!v) return [];
  const match = or(ilike(employees.employeeCode, `${v}%`), ilike(employees.name, `%${v}%`));
  const rank = sql`case when lower(${employees.employeeCode}) = lower(${v}) then 0 when ${employees.employeeCode} ilike ${`${v}%`} then 1 else 2 end`;
  if (ref === "employees") {
    const rows = await db.select().from(employees).where(and(eq(employees.tenantId, tenantId), match, siteCondition("employees", siteIds))).orderBy(rank, employees.employeeCode).limit(limit);
    return rows.map((e) => ({
      id: e.id, code: e.employeeCode, label: `${e.employeeCode} - ${e.name}`, name: e.name, father: e.fatherSpouseName ?? "", gender: e.gender ?? "",
      dob: e.dateOfBirth ?? "", uan: e.uan ?? "", esiNo: e.esiNo ?? "", status: e.status,
    }));
  }
  const rows = await db.select({ p: placements, e: employees, s: sites }).from(placements)
    .innerJoin(employees, eq(employees.id, placements.employeeId)).innerJoin(sites, eq(sites.id, placements.siteId))
    .where(and(eq(placements.tenantId, tenantId), match, siteCondition("placements", siteIds)))
    .orderBy(rank, sql`case when ${placements.status} = 'Active' then 0 else 1 end`, employees.employeeCode, desc(placements.dateOfJoining)).limit(limit);
  return rows.map(({ p, e, s }) => ({
    id: p.id, code: e.employeeCode, label: `${e.name} (${e.employeeCode}) | ${s.siteCode} | ${p.designation}${p.status === "Active" ? "" : " | ended"}`,
    name: e.name, father: e.fatherSpouseName ?? "", gender: e.gender ?? "", dob: e.dateOfBirth ?? "", uan: e.uan ?? "", esiNo: e.esiNo ?? "", status: p.status,
    site: s.siteCode, siteName: s.siteName, state: s.stateName, designation: p.designation, doj: p.dateOfJoining, doe: p.dateOfExit ?? "",
  }));
}

/**
 * Reference options needed to read a submitted form: full lists for small masters, and for employees and
 * placements only the submitted ids (or the Employee ID typed, resolved to its active placement).
 */
export async function refsForSubmit(db: DB, tenantId: number, res: ResourceDef, raw: Record<string, string | undefined>, siteIds?: SiteIds) {
  const refs: Partial<Record<RefKey, RefOption[]>> = {};
  for (const f of res.fields) {
    if (f.optionsRef) refs[f.optionsRef] ??= await refOptions(db, tenantId, f.optionsRef, undefined, siteIds);
    if (!f.ref) continue;
    if (!PICKER_REFS.includes(f.ref)) { refs[f.ref] ??= await refOptions(db, tenantId, f.ref, undefined, siteIds); continue; }
    const v = (raw[f.name] ?? "").trim();
    if (!v) continue;
    let got: RefOption[];
    if (/^\d+$/.test(v)) got = await refOptions(db, tenantId, f.ref, [Number(v)], siteIds);
    else {
      const hits = (await lookupWorkers(db, tenantId, f.ref as "employees" | "placements", v.split(/\s[-|(]/)[0], 5, siteIds)).filter((h) => h.code.toLowerCase() === v.split(/\s[-|(]/)[0].toLowerCase());
      const best = hits.find((h) => h.status === "Active") ?? hits[0];
      got = best ? [{ id: best.id, code: v, label: best.label }] : [];
    }
    refs[f.ref] = [...(refs[f.ref] ?? []), ...got];
  }
  return refs;
}

function resolveRef(options: RefOption[], raw: string): number | null {
  const v = raw.trim().toLowerCase();
  if (!v) return null;
  const hit = options.find((o) => o.code.toLowerCase() === v) ?? options.find((o) => o.label.toLowerCase() === v)
    ?? options.find((o) => o.label.toLowerCase().startsWith(v + " ("))
    ?? options.find((o) => v.startsWith(o.code.toLowerCase() + " ") || v.startsWith(o.code.toLowerCase() + " -"));
  if (hit) return hit.id;
  // "Alpha Chennai Plant" style: match on the name part before " ("
  const byName = options.filter((o) => o.label.toLowerCase().split(" (")[0] === v);
  return byName.length === 1 ? byName[0].id : null;
}

// ---------------------------------------------------------------- value parsing
const MON3: Record<string, number> = Object.fromEntries(MONTHS.map((m, i) => [m.slice(0, 3).toLowerCase(), i + 1]));

export function parseDate(raw: string): string | null {
  const v = raw.trim();
  if (!v) return null;
  let m = v.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = v.match(/^(\d{1,2})[-/ ]([A-Za-z]{3})[A-Za-z]*[-/ ](\d{4})$/);
  if (m && MON3[m[2].toLowerCase()]) return `${m[3]}-${String(MON3[m[2].toLowerCase()]).padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  m = v.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/); // dd-mm-yyyy (Indian order)
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  return "invalid";
}

export function coerce(f: FieldDef, raw: string | null | undefined, refs?: RefOption[]): { value: unknown; error?: string } {
  const v = (raw ?? "").toString().trim();
  if (f.type === "checkbox") return { value: ["true", "on", "yes", "1", "y"].includes(v.toLowerCase()) };
  if (!v) {
    if (f.required) return { value: null, error: `${f.label} is required` };
    if (f.type === "money" || f.type === "number") return { value: f.name === "latitude" || f.name === "longitude" ? null : 0 };
    return { value: f.default !== undefined && f.type === "select" ? f.default : null };
  }
  switch (f.type) {
    case "money":
    case "number": {
      const n = Number(v.replace(/,/g, ""));
      if (!Number.isFinite(n)) return { value: null, error: `${f.label}: "${v}" is not a number` };
      return { value: n };
    }
    case "date": {
      const d = parseDate(v);
      if (d === "invalid") return { value: null, error: `${f.label}: "${v}" is not a date (use 2026-12-31 or 31-Dec-2026)` };
      return { value: d };
    }
    case "select": {
      const opt = f.options?.find((o) => o.toLowerCase() === v.toLowerCase());
      if (!opt) return { value: null, error: `${f.label}: "${v}" is not one of ${f.options?.join(", ")}` };
      return { value: opt };
    }
    case "email":
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return { value: null, error: `${f.label}: "${v}" is not an email` };
      return { value: v.toLowerCase() };
    case "ref": {
      if (/^\d+$/.test(v) && refs?.some((o) => o.id === Number(v))) return { value: Number(v) };
      const id = refs ? resolveRef(refs, v) : null;
      if (!id) return { value: null, error: `${f.label}: "${v}" was not found` };
      return { value: id };
    }
    default:
      return { value: v.slice(0, f.type === "textarea" ? 4000 : 500) };
  }
}

// ---------------------------------------------------------------- hooks
/** Sites, minimum wages and templates loaded once for a bulk import or re-check (instead of per row). */
export interface HookCache {
  sites: Map<number, typeof sites.$inferSelect>;
  mw: (typeof minimumWages.$inferSelect)[];
  templates: Map<number, typeof salaryTemplates.$inferSelect>;
}
export async function loadHookCache(db: DB, tenantId: number): Promise<HookCache> {
  const [ss, mw, tps] = await Promise.all([
    db.select().from(sites).where(eq(sites.tenantId, tenantId)),
    db.select().from(minimumWages).where(eq(minimumWages.tenantId, tenantId)),
    db.select().from(salaryTemplates).where(eq(salaryTemplates.tenantId, tenantId)),
  ]);
  return { sites: new Map(ss.map((x) => [x.id, x])), mw, templates: new Map(tps.map((x) => [x.id, x])) };
}

async function placementHook(db: DB, tenantId: number, v: Record<string, unknown>, cache?: HookCache) {
  const c = cache ?? await loadHookCache(db, tenantId);
  const site = c.sites.get(v.siteId as number);
  if (!site) throw new UserError("Site not found.");
  if (!v.zone || v.zone === "All Zones") v.zone = site.zone || "All Zones";
  if (!v.schedule) v.schedule = site.schedule;
  const today = new Date().toISOString().slice(0, 10);
  const mw = pickMinimumWage(c.mw, { state: site.stateName, zone: v.zone as string, schedule: v.schedule as string, skill: v.skill as string, onDate: today });
  const mwBD = mw ? r2(mw.basicPerMonth + mw.vdaPerMonth) : 0;
  if (v.salaryTemplateId && v.wageType !== "Daily" && !Number(v.basic)) {
    const tp = c.templates.get(v.salaryTemplateId as number);
    if (tp?.ctcStructure) {
      // a template that starts from the CTC
      if (!Number(v.ctcMonthly)) throw new UserError("Enter the CTC per month: this salary template works the pay out from it.");
      const { breakupFor } = await import("./salary");
      const b = await breakupFor(db, tenantId, tp.id, Number(v.ctcMonthly), site.id);
      if (b?.error) throw new UserError(b.error);
      if (b) Object.assign(v, { basic: b.basic, da: b.da, hra: b.hra, conveyance: b.conveyance, special: b.special });
    } else if (tp) {
      let bd = mwBD;
      if (tp.basicDaRule === "Minimum wage plus fixed top-up") bd = mwBD + tp.topUpAmount;
      else if (tp.basicDaRule === "Fixed amount") bd = tp.topUpAmount;
      const da = r2((bd * tp.daSharePct) / 100);
      v.da = da;
      v.basic = r2(bd - da);
      v.hra = r2((bd * tp.hraPct) / 100);
      v.conveyance = tp.conveyance;
      v.special = tp.specialAllowance;
    }
  }
  const mine = v.wageType === "Daily" ? r2(Number(v.dailyRate) * 26) : r2(Number(v.basic) + Number(v.da));
  v.minWage = mwBD;
  v.minWageCheck = !mw ? "Not checked: no minimum wage row for this state, zone, schedule and skill"
    : mine < mwBD ? `BELOW minimum wage by Rs ${r2(mwBD - mine)}` : `OK (minimum Rs ${mwBD})`;
}

/** Masters that come from the central (Developer Admin) masters: a company edit marks the row as its own. */
export const CENTRAL_RESOURCES = ["statutory", "pt-slabs", "leave-policies", "minimum-wages", "tds-settings", "tds-slabs", "holidays", "form-numbers"];

async function beforeSave(db: DB, tenantId: number, res: ResourceDef, v: Record<string, unknown>, id: number | null, cache?: HookCache) {
  const isNew = id == null;
  if (res.key === "placements") await placementHook(db, tenantId, v, cache);
  // approved and locked months cannot change
  if (res.key === "monthly-inputs") {
    if (!isNew) await assertPeriodOpen(db, tenantId, (await getRecord(db, tenantId, res, id!))?.periodId as number);
    await assertPeriodOpen(db, tenantId, v.periodId as number);
  }
  if (res.key === "advances" && !isNew) await assertAdvanceEditable(db, tenantId, id!);
  if (res.key === "maternity" || res.key === "accidents") {
    const dateField = res.key === "maternity" ? "leaveFrom" : "accidentDate";
    if (!isNew) {
      const old = await getRecord(db, tenantId, res, id!);
      await assertDateOpenForPlacement(db, tenantId, old?.placementId as number, old?.[dateField] as string);
    }
    await assertDateOpenForPlacement(db, tenantId, v.placementId as number, v[dateField] as string);
  }
  if (res.key === "maternity") {
    const [w] = await db.select({ g: employees.gender }).from(placements).innerJoin(employees, eq(employees.id, placements.employeeId)).where(and(eq(placements.tenantId, tenantId), eq(placements.id, v.placementId as number)));
    if (w?.g === "Male") throw new UserError("Maternity benefit is for women workers: check the gender in the employee master.");
    const m = v as unknown as MaternityLeave;
    if (m.leaveFrom && !m.leaveTo) v.leaveTo = maternityEnd({ ...m, leaveTo: null });
    else if (m.leaveFrom && m.leaveTo && m.leaveTo < m.leaveFrom) throw new UserError("The leave cannot end before it starts.");
  }
  if (!isNew && CENTRAL_RESOURCES.includes(res.key) && !v.__central) {
    const old = await getRecord(db, tenantId, res, id!);
    if (old?.centralId) v.overridden = true;
  }
  delete v.__central;
  // a licence number means the site has a licence (CSV files have no tick for it); without the tick there is no number
  if (res.key === "sites" && "siteLicenceNo" in v) { v.hasClra = !!v.siteLicenceNo || !!v.hasClra; }
  if (res.key === "employees") {
    for (const k of ["pan", "ifsc"]) if (typeof v[k] === "string") v[k] = (v[k] as string).toUpperCase();
  }
  if (res.key === "advances" && isNew) v.balance = v.totalAmount;
  if (res.key === "leave-balances") {
    v.closing = r2(Number(v.opening ?? 0) + Number(v.accrued ?? 0) - Number(v.taken ?? 0) - Number(v.encashed ?? 0));
  }
  if (res.key === "bank-layouts" && typeof v.columnOrder === "string") v.columnOrder = (v.columnOrder as string).toUpperCase().replace(/\s+/g, "");
}

/** Placements are re-checked when a minimum wage row changes. */
export async function recheckMinimumWages(db: DB, tenantId: number) {
  const rows = await db.select().from(placements).where(and(eq(placements.tenantId, tenantId), eq(placements.status, "Active")));
  const cache = await loadHookCache(db, tenantId);
  for (const p of rows) {
    const v: Record<string, unknown> = { ...p, salaryTemplateId: null };
    await placementHook(db, tenantId, v, cache);
    if (v.minWageCheck !== p.minWageCheck || v.minWage !== p.minWage) {
      await db.update(placements).set({ minWage: v.minWage as number, minWageCheck: v.minWageCheck as string }).where(eq(placements.id, p.id));
    }
  }
}

// ---------------------------------------------------------------- CRUD
const col = (res: ResourceDef, name: string) => res.table[name];

export async function listRecords(db: DB, tenantId: number, res: ResourceDef, opts: { q?: string; page?: number; pageSize?: number; filter?: Record<string, string>; siteIds?: SiteIds }) {
  const pageSize = opts.pageSize ?? 50;
  const page = Math.max(1, opts.page ?? 1);
  const conds: SQL[] = [eq(col(res, "tenantId"), tenantId)];
  const inSites = siteCondition(res.key, opts.siteIds);
  if (inSites) conds.push(inSites);
  if (opts.q && res.search?.length) {
    const like = `%${opts.q.replace(/[%_]/g, "")}%`;
    conds.push(or(...res.search.map((f) => ilike(col(res, f), like)))!);
  }
  for (const [k, v] of Object.entries(opts.filter ?? {})) {
    const f = res.fields.find((x) => x.name === k);
    if (f && v) conds.push(eq(col(res, k), f.type === "ref" || f.type === "number" ? Number(v) : v));
  }
  const where = and(...conds);
  const order = res.orderBy ? asc(col(res, res.orderBy)) : asc(col(res, "id"));
  const rows = (await db.select().from(res.table).where(where).orderBy(order, asc(col(res, "id"))).limit(pageSize).offset((page - 1) * pageSize)) as Row[];
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(res.table).where(where);
  return { rows, total: n, page, pageSize };
}

export async function getRecord(db: DB, tenantId: number, res: ResourceDef, id: number, siteIds?: SiteIds): Promise<Row | null> {
  const [row] = await db.select().from(res.table).where(and(eq(col(res, "tenantId"), tenantId), eq(col(res, "id"), id), siteCondition(res.key, siteIds)));
  return (row as Row) ?? null;
}

export async function loadRefs(db: DB, tenantId: number, res: ResourceDef, siteIds?: SiteIds) {
  const refs: Partial<Record<RefKey, RefOption[]>> = {};
  for (const f of res.fields) {
    if (f.ref && !refs[f.ref]) refs[f.ref] = await refOptions(db, tenantId, f.ref, undefined, siteIds);
    if (f.optionsRef && !refs[f.optionsRef]) refs[f.optionsRef] = await refOptions(db, tenantId, f.optionsRef, undefined, siteIds);
    if (f.suggestRef && !refs[f.suggestRef]) refs[f.suggestRef] = await refOptions(db, tenantId, f.suggestRef, undefined, siteIds);
  }
  return refs;
}

/** "Add new…" chosen in a select: adds the typed name to its master and puts it in the submitted values. */
export async function addNewOptions(db: DB, tenantId: number, res: ResourceDef, raw: Record<string, string>) {
  for (const f of res.fields) {
    if (!f.addable || f.optionsRef !== "schedules" || raw[f.name] !== NEW_OPTION) continue;
    const name = (raw[`${f.name}__new`] ?? "").trim().replace(/\s+/g, " ").slice(0, 120);
    if (!name) { raw[f.name] = ""; continue; }
    const same = (await db.select().from(schedules).where(eq(schedules.tenantId, tenantId))).find((x) => x.name.toLowerCase() === name.toLowerCase());
    if (!same) await db.insert(schedules).values({ tenantId, name });
    else if (!same.active) await db.update(schedules).set({ active: true }).where(eq(schedules.id, same.id));
    raw[f.name] = same?.name ?? name;
  }
}

/** Parses raw form/CSV values into a record. Returns errors instead of throwing. */
export function parseValues(res: ResourceDef, raw: Record<string, string | undefined>, refs: Partial<Record<RefKey, RefOption[]>>, partial = false) {
  const values: Record<string, unknown> = {};
  const errors: string[] = [];
  for (const f of res.fields) {
    if (f.readOnly) continue;
    if (partial && raw[f.name] === undefined) continue;
    // a select whose choices come from a master (leave types): its codes are the allowed values
    const fd = f.optionsRef && refs[f.optionsRef] ? { ...f, options: refs[f.optionsRef]!.map((o) => o.code) } : f;
    const { value, error } = coerce(fd, raw[f.name], f.ref ? refs[f.ref] : undefined);
    if (error) errors.push(error);
    else values[f.name] = value;
  }
  return { values, errors };
}

export async function saveRecord(db: DB, tenantId: number, res: ResourceDef, id: number | null, values: Record<string, unknown>, opts: { cache?: HookCache; skipRecheck?: boolean; siteIds?: SiteIds } = {}) {
  if (scoped(opts.siteIds)) {
    if (id != null && !(await getRecord(db, tenantId, res, id, opts.siteIds))) throw new UserError("Record not found.");
    const merged = id != null ? { ...(await getRecord(db, tenantId, res, id)), ...values } : values;
    await assertValuesInSites(db, tenantId, res.key, merged, opts.siteIds, id == null);
  }
  await beforeSave(db, tenantId, res, values, id, opts.cache);
  try {
    if (id == null) {
      const [row] = await db.insert(res.table).values({ ...values, tenantId }).returning();
      return row as Row;
    }
    const [row] = await db.update(res.table).set(values).where(and(eq(col(res, "tenantId"), tenantId), eq(col(res, "id"), id))).returning();
    if (!row) throw new UserError("Record not found.");
    return row as Row;
  } catch (e) {
    throw friendlyDbError(e);
  } finally {
    if (res.key === "minimum-wages" && !opts.skipRecheck) await recheckMinimumWages(db, tenantId);
  }
}

export async function deleteRecord(db: DB, tenantId: number, res: ResourceDef, id: number, siteIds?: SiteIds) {
  if (scoped(siteIds) && !(await getRecord(db, tenantId, res, id, siteIds))) throw new UserError("Record not found.");
  if (res.key === "monthly-inputs") await assertPeriodOpen(db, tenantId, (await getRecord(db, tenantId, res, id))?.periodId as number);
  if (res.key === "advances") await assertAdvanceEditable(db, tenantId, id);
  if (res.key === "maternity" || res.key === "accidents") {
    const old = await getRecord(db, tenantId, res, id);
    await assertDateOpenForPlacement(db, tenantId, old?.placementId as number, old?.[res.key === "maternity" ? "leaveFrom" : "accidentDate"] as string);
  }
  try {
    await db.delete(res.table).where(and(eq(col(res, "tenantId"), tenantId), eq(col(res, "id"), id)));
  } catch (e) {
    throw friendlyDbError(e);
  }
}

export function friendlyDbError(e: unknown): Error {
  const err = e as { code?: string; detail?: string; cause?: { code?: string; detail?: string }; message?: string };
  const code = err.code ?? err.cause?.code;
  if (code === "23505") {
    // name the field that clashes: "Key (tenant_id, name)=(2, Security) already exists."
    const m = /Key \(([^)]*)\)=\(([^)]*)\)/.exec(err.detail ?? err.cause?.detail ?? "");
    if (m) {
      const cols = m[1].split(",").map((c) => c.trim());
      const vals = m[2].split(",").map((v) => v.trim());
      const i = cols.findIndex((c) => c !== "tenant_id");
      if (i >= 0) return new UserError(`There is already one with the ${cols[i].replace(/_id$/, "").replace(/_/g, " ")} "${vals[i]}". Use another, or open the existing one.`);
    }
    return new UserError("A record with the same name or code already exists.");
  }
  if (code === "23503") return new UserError("This record is used elsewhere (for example in a placement or payroll), so it cannot be deleted. Mark it inactive instead.");
  return e instanceof Error ? e : new Error(String(e));
}

// ---------------------------------------------------------------- CSV
const norm = (h: string) => h.trim().toLowerCase().replace(/[^a-z0-9]+/g, "");

/** Unique keys used to update an existing row instead of adding a duplicate. */
const UPSERT_KEY: Record<string, string> = {
  employees: "employeeCode", clients: "clientCode", sites: "siteCode", "pay-components": "code", "salary-templates": "name",
};

export async function importCsv(db: DB, tenantId: number, res: ResourceDef, text: string, siteIds?: SiteIds) {
  const parsed = Papa.parse<Record<string, string>>(text.replace(/^﻿/, ""), { header: true, skipEmptyLines: "greedy" });
  const headerMap = new Map<string, FieldDef>();
  for (const h of parsed.meta.fields ?? []) {
    const n = norm(h);
    const f = res.fields.find((x) => norm(x.name) === n || norm(x.label) === n || x.aliases?.some((a) => norm(a) === n));
    if (f && !f.readOnly) headerMap.set(h, f);
  }
  const missing = res.fields.filter((f) => f.required && ![...headerMap.values()].includes(f));
  if (missing.length) {
    return { inserted: 0, updated: 0, errors: [{ line: 1, message: `Missing columns: ${missing.map((f) => f.label).join(", ")}` }] };
  }
  const refs = await loadRefs(db, tenantId, res, siteIds);
  const key = UPSERT_KEY[res.key];
  const cache = res.key === "placements" ? await loadHookCache(db, tenantId) : undefined;
  // existing codes looked up once, not per row
  const existingByKey = new Map<string, number>();
  if (key) {
    const ex = (await db.select({ id: col(res, "id"), k: col(res, key) }).from(res.table).where(eq(col(res, "tenantId"), tenantId))) as { id: number; k: string }[];
    for (const r of ex) existingByKey.set(String(r.k).toLowerCase(), r.id);
  }
  let inserted = 0, updated = 0;
  const errors: { line: number; message: string }[] = [];
  for (let i = 0; i < parsed.data.length; i++) {
    const line = i + 2;
    const raw: Record<string, string> = {};
    for (const [h, f] of headerMap) raw[f.name] = parsed.data[i][h];
    const { values, errors: errs } = parseValues(res, raw, refs, true);
    for (const f of res.fields) if (values[f.name] == null && f.default !== undefined && !(f.name in raw)) values[f.name] = f.default;
    if (errs.length) { errors.push({ line, message: errs.join("; ") }); continue; }
    try {
      const existingId = key && values[key] ? existingByKey.get(String(values[key]).toLowerCase()) ?? null : null;
      const row = await saveRecord(db, tenantId, res, existingId, values, { cache, skipRecheck: true, siteIds });
      if (existingId) updated++; else inserted++;
      if (key && values[key]) existingByKey.set(String(values[key]).toLowerCase(), row.id);
      if (res.key === "sites" && cache) cache.sites.set(row.id, row as never);
      if (!existingId && (res.key === "clients" || res.key === "sites" || res.key === "employees" || res.key === "salary-templates" || res.key === "pay-components")) {
        // later rows in the same file may refer to the new record: add it instead of reloading every row
        const refKey = ({ clients: "clients", sites: "sites", employees: "employees", "salary-templates": "salaryTemplates", "pay-components": "payComponents" } as const)[res.key];
        if (refs[refKey]) {
          const [opt] = (await refOptions(db, tenantId, refKey, [row.id]));
          if (opt) refs[refKey]!.push(opt);
        }
      }
    } catch (e) {
      errors.push({ line, message: e instanceof Error ? e.message : String(e) });
    }
  }
  if (res.key === "minimum-wages" && inserted + updated > 0) await recheckMinimumWages(db, tenantId);
  return { inserted, updated, errors };
}

export function toCsv(headers: string[], rows: (string | number | boolean | null | undefined)[][]): string {
  return Papa.unparse({ fields: headers, data: rows.map((r) => r.map((x) => (x == null ? "" : x))) }) + "\n";
}

export async function exportCsv(db: DB, tenantId: number, res: ResourceDef, siteIds?: SiteIds) {
  const refs = await loadRefs(db, tenantId, res, siteIds);
  const rows = (await db.select().from(res.table).where(and(eq(col(res, "tenantId"), tenantId), siteCondition(res.key, siteIds))).orderBy(asc(col(res, "id")))) as Row[];
  const fields = res.fields;
  return toCsv(fields.map((f) => f.label), rows.map((r) => fields.map((f) => {
    const v = r[f.name];
    if (f.ref) return refs[f.ref]?.find((o) => o.id === v)?.code ?? "";
    return v as string;
  })));
}

/** Removes ids that do not belong to the tenant (defence in depth for bulk actions). */
export async function ownedIds(db: DB, tenantId: number, table: typeof placements | typeof advances, ids: number[]) {
  if (!ids.length) return [];
  const rows = await db.select({ id: table.id }).from(table).where(and(eq(table.tenantId, tenantId), inArray(table.id, ids)));
  return rows.map((r) => r.id);
}
