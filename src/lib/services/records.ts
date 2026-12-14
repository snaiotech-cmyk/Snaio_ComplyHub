/** Generic list / save / delete / CSV import for the screens defined in resources.ts. */
import { and, asc, desc, eq, ilike, inArray, lte, or, sql, type SQL } from "drizzle-orm";
import Papa from "papaparse";
import type { DB } from "../db";
import {
  advances, clients, employees, minimumWages, payComponents, periods, placements, salaryTemplates, sites,
} from "../db/schema";
import { r2 } from "../payroll/round";
import type { FieldDef, RefKey, ResourceDef } from "../resources";
import { MONTHS } from "../seeds";
import { UserError } from "./monthly";

export type Row = Record<string, unknown> & { id: number };
export interface RefOption { id: number; label: string; code: string }

// ---------------------------------------------------------------- lookups
export async function refOptions(db: DB, tenantId: number, ref: RefKey): Promise<RefOption[]> {
  switch (ref) {
    case "clients":
      return (await db.select().from(clients).where(eq(clients.tenantId, tenantId)).orderBy(clients.clientCode))
        .map((c) => ({ id: c.id, code: c.clientCode, label: `${c.clientName} (${c.clientCode})` }));
    case "sites":
      return (await db.select().from(sites).where(eq(sites.tenantId, tenantId)).orderBy(sites.siteCode))
        .map((s) => ({ id: s.id, code: s.siteCode, label: `${s.siteName} (${s.siteCode})` }));
    case "employees":
      return (await db.select({ id: employees.id, code: employees.employeeCode, name: employees.name }).from(employees)
        .where(eq(employees.tenantId, tenantId)).orderBy(employees.employeeCode))
        .map((e) => ({ id: e.id, code: e.code, label: `${e.code} - ${e.name}` }));
    case "salaryTemplates":
      return (await db.select().from(salaryTemplates).where(eq(salaryTemplates.tenantId, tenantId)).orderBy(salaryTemplates.name))
        .map((t) => ({ id: t.id, code: t.name, label: t.name }));
    case "payComponents":
      return (await db.select().from(payComponents).where(eq(payComponents.tenantId, tenantId)).orderBy(payComponents.sortOrder))
        .map((c) => ({ id: c.id, code: c.code, label: `${c.name} (${c.code})` }));
    case "placements":
      return (await db.select({ id: placements.id, code: employees.employeeCode, name: employees.name, site: sites.siteCode, des: placements.designation, st: placements.status })
        .from(placements).innerJoin(employees, eq(employees.id, placements.employeeId)).innerJoin(sites, eq(sites.id, placements.siteId))
        .where(eq(placements.tenantId, tenantId)).orderBy(employees.employeeCode))
        .map((p) => ({ id: p.id, code: p.code, label: `${p.name} (${p.code}) | ${p.site} | ${p.des}${p.st === "Active" ? "" : " | ended"}` }));
    case "periods":
      return (await db.select({ id: periods.id, y: periods.year, m: periods.month, site: sites.siteCode, st: periods.status })
        .from(periods).innerJoin(sites, eq(sites.id, periods.siteId)).where(eq(periods.tenantId, tenantId))
        .orderBy(desc(periods.year), desc(periods.month), sites.siteCode).limit(500))
        .map((p) => ({ id: p.id, code: `${p.site}-${p.y}-${p.m}`, label: `${MONTHS[p.m - 1].slice(0, 3)}-${p.y} (${p.site})${p.st === "Locked" ? " locked" : ""}` }));
  }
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
async function placementHook(db: DB, tenantId: number, v: Record<string, unknown>) {
  const [site] = await db.select().from(sites).where(and(eq(sites.tenantId, tenantId), eq(sites.id, v.siteId as number)));
  if (!site) throw new UserError("Site not found.");
  if (!v.zone || v.zone === "All Zones") v.zone = site.zone || "All Zones";
  if (!v.schedule) v.schedule = site.schedule;
  const today = new Date().toISOString().slice(0, 10);
  const [mw] = await db.select().from(minimumWages).where(and(
    eq(minimumWages.tenantId, tenantId), eq(minimumWages.stateName, site.stateName), eq(minimumWages.schedule, (v.schedule as string) ?? ""),
    eq(minimumWages.skill, v.skill as string), eq(minimumWages.active, true), lte(minimumWages.effectiveFrom, today),
    or(eq(minimumWages.zone, v.zone as string), eq(minimumWages.zone, "All Zones")),
  )).orderBy(desc(minimumWages.effectiveFrom)).limit(1);
  const mwBD = mw ? r2(mw.basicPerMonth + mw.vdaPerMonth) : 0;
  if (v.salaryTemplateId && v.wageType !== "Daily" && !Number(v.basic)) {
    const [tp] = await db.select().from(salaryTemplates).where(and(eq(salaryTemplates.tenantId, tenantId), eq(salaryTemplates.id, v.salaryTemplateId as number)));
    if (tp) {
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

async function beforeSave(db: DB, tenantId: number, res: ResourceDef, v: Record<string, unknown>, isNew: boolean) {
  if (res.key === "placements") await placementHook(db, tenantId, v);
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
  for (const p of rows) {
    const v: Record<string, unknown> = { ...p, salaryTemplateId: null };
    await placementHook(db, tenantId, v);
    if (v.minWageCheck !== p.minWageCheck || v.minWage !== p.minWage) {
      await db.update(placements).set({ minWage: v.minWage as number, minWageCheck: v.minWageCheck as string }).where(eq(placements.id, p.id));
    }
  }
}

// ---------------------------------------------------------------- CRUD
const col = (res: ResourceDef, name: string) => res.table[name];

export async function listRecords(db: DB, tenantId: number, res: ResourceDef, opts: { q?: string; page?: number; pageSize?: number; filter?: Record<string, string> }) {
  const pageSize = opts.pageSize ?? 50;
  const page = Math.max(1, opts.page ?? 1);
  const conds: SQL[] = [eq(col(res, "tenantId"), tenantId)];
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

export async function getRecord(db: DB, tenantId: number, res: ResourceDef, id: number): Promise<Row | null> {
  const [row] = await db.select().from(res.table).where(and(eq(col(res, "tenantId"), tenantId), eq(col(res, "id"), id)));
  return (row as Row) ?? null;
}

export async function loadRefs(db: DB, tenantId: number, res: ResourceDef) {
  const refs: Partial<Record<RefKey, RefOption[]>> = {};
  for (const f of res.fields) if (f.ref && !refs[f.ref]) refs[f.ref] = await refOptions(db, tenantId, f.ref);
  return refs;
}

/** Parses raw form/CSV values into a record. Returns errors instead of throwing. */
export function parseValues(res: ResourceDef, raw: Record<string, string | undefined>, refs: Partial<Record<RefKey, RefOption[]>>, partial = false) {
  const values: Record<string, unknown> = {};
  const errors: string[] = [];
  for (const f of res.fields) {
    if (f.readOnly) continue;
    if (partial && raw[f.name] === undefined) continue;
    const { value, error } = coerce(f, raw[f.name], f.ref ? refs[f.ref] : undefined);
    if (error) errors.push(error);
    else values[f.name] = value;
  }
  return { values, errors };
}

export async function saveRecord(db: DB, tenantId: number, res: ResourceDef, id: number | null, values: Record<string, unknown>) {
  await beforeSave(db, tenantId, res, values, id == null);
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
    if (res.key === "minimum-wages") await recheckMinimumWages(db, tenantId);
  }
}

export async function deleteRecord(db: DB, tenantId: number, res: ResourceDef, id: number) {
  try {
    await db.delete(res.table).where(and(eq(col(res, "tenantId"), tenantId), eq(col(res, "id"), id)));
  } catch (e) {
    throw friendlyDbError(e);
  }
}

export function friendlyDbError(e: unknown): Error {
  const err = e as { code?: string; cause?: { code?: string }; message?: string };
  const code = err.code ?? err.cause?.code;
  if (code === "23505") return new UserError("A record with the same code already exists.");
  if (code === "23503") return new UserError("This record is used elsewhere (for example in a placement or payroll), so it cannot be deleted. Mark it inactive instead.");
  return e instanceof Error ? e : new Error(String(e));
}

// ---------------------------------------------------------------- CSV
const norm = (h: string) => h.trim().toLowerCase().replace(/[^a-z0-9]+/g, "");

/** Unique keys used to update an existing row instead of adding a duplicate. */
const UPSERT_KEY: Record<string, string> = {
  employees: "employeeCode", clients: "clientCode", sites: "siteCode", "pay-components": "code", "salary-templates": "name",
};

export async function importCsv(db: DB, tenantId: number, res: ResourceDef, text: string) {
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
  const refs = await loadRefs(db, tenantId, res);
  const key = UPSERT_KEY[res.key];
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
      let existingId: number | null = null;
      if (key && values[key]) {
        const [ex] = await db.select({ id: col(res, "id") }).from(res.table)
          .where(and(eq(col(res, "tenantId"), tenantId), sql`lower(${col(res, key)}) = ${String(values[key]).toLowerCase()}`));
        existingId = (ex?.id as number) ?? null;
      }
      await saveRecord(db, tenantId, res, existingId, values);
      if (existingId) updated++; else inserted++;
      if (res.key === "clients" || res.key === "sites" || res.key === "employees" || res.key === "salary-templates" || res.key === "pay-components") {
        // later rows in the same file may refer to the new record
        const refKey = ({ clients: "clients", sites: "sites", employees: "employees", "salary-templates": "salaryTemplates", "pay-components": "payComponents" } as const)[res.key];
        if (refs[refKey]) refs[refKey] = await refOptions(db, tenantId, refKey);
      }
    } catch (e) {
      errors.push({ line, message: e instanceof Error ? e.message : String(e) });
    }
  }
  return { inserted, updated, errors };
}

export function toCsv(headers: string[], rows: (string | number | boolean | null | undefined)[][]): string {
  return Papa.unparse({ fields: headers, data: rows.map((r) => r.map((x) => (x == null ? "" : x))) }) + "\n";
}

export async function exportCsv(db: DB, tenantId: number, res: ResourceDef) {
  const refs = await loadRefs(db, tenantId, res);
  const rows = (await db.select().from(res.table).where(eq(col(res, "tenantId"), tenantId)).orderBy(asc(col(res, "id")))) as Row[];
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
