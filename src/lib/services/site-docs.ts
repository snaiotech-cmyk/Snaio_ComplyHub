/** Acts and documents chosen per site: what the company switched on applies to every site unless it is switched off there. */
import { and, eq, inArray } from "drizzle-orm";
import type { DB } from "../db";
import { actDocuments, acts, periods, siteDocOffs, sites } from "../db/schema";
import { actCovers } from "../statutory-library";
import { UserError } from "./monthly";
import { docKeyOf, listActs } from "./statutory";

export type Offs = Map<number, { act: Set<number>; doc: Set<number> }>;

export async function siteOffs(db: DB, tenantId: number, siteIds?: number[]): Promise<Offs> {
  const rows = await db.select().from(siteDocOffs).where(and(eq(siteDocOffs.tenantId, tenantId), siteIds ? inArray(siteDocOffs.siteId, siteIds.length ? siteIds : [-1]) : undefined));
  const m: Offs = new Map();
  for (const r of rows) {
    if (!m.has(r.siteId)) m.set(r.siteId, { act: new Set(), doc: new Set() });
    m.get(r.siteId)![r.kind === "act" ? "act" : "doc"].add(r.refId);
  }
  return m;
}
export const onAtSite = (offs: Offs, siteId: number, actId: number, docId: number) => { const o = offs.get(siteId); return !o || (!o.act.has(actId) && !o.doc.has(docId)); };

/** Every act the company uses in this site's state, with what is on at the site. */
export async function siteSetup(db: DB, tenantId: number, siteId: number) {
  const [site] = await db.select().from(sites).where(and(eq(sites.tenantId, tenantId), eq(sites.id, siteId)));
  if (!site) throw new UserError("Site not found.");
  const off = (await siteOffs(db, tenantId, [siteId])).get(siteId);
  const list = (await listActs(db, tenantId)).filter((x) => actCovers(x.act, site.stateName)).map(({ act, docs }) => {
    const on = !off?.act.has(act.id);
    return { act, on, docs: docs.map((d) => ({ doc: d, on: on && !off?.doc.has(d.id) })) };
  });
  const all = list.flatMap((x) => x.docs);
  return { site, list, on: all.filter((d) => d.on).length, total: all.length };
}

export async function setSiteDoc(db: DB, tenantId: number, siteId: number, kind: "act" | "doc", refId: number, on: boolean) {
  const [site] = await db.select({ id: sites.id }).from(sites).where(and(eq(sites.tenantId, tenantId), eq(sites.id, siteId)));
  if (!site) throw new UserError("Site not found.");
  const t = kind === "act" ? acts : actDocuments;
  const [ref] = await db.select({ id: t.id }).from(t).where(and(eq(t.tenantId, tenantId), eq(t.id, refId)));
  if (!ref) throw new UserError(kind === "act" ? "Act not found." : "Document not found.");
  if (on) await db.delete(siteDocOffs).where(and(eq(siteDocOffs.tenantId, tenantId), eq(siteDocOffs.siteId, siteId), eq(siteDocOffs.kind, kind), eq(siteDocOffs.refId, refId)));
  else await db.insert(siteDocOffs).values({ tenantId, siteId, kind, refId }).onConflictDoNothing();
}

/**
 * The sites (of the given ones) a document may be made for. A document no act of the company covers in the site's state
 * (the bank sheet, the dues summary) is always allowed; otherwise it must be switched on for the company and for the site.
 */
export async function allowedSites(db: DB, tenantId: number, docKey: string, list: { id: number; state: string }[]): Promise<Set<number>> {
  const docs = (await db.select({ d: actDocuments, a: acts }).from(actDocuments).innerJoin(acts, eq(acts.id, actDocuments.actId)).where(eq(actDocuments.tenantId, tenantId))).filter((x) => docKeyOf(x.d) === docKey);
  if (!docs.length) return new Set(list.map((s) => s.id));
  const offs = await siteOffs(db, tenantId);
  return new Set(list.filter((s) => {
    const here = docs.filter((x) => actCovers(x.a, s.state));
    return !here.length || here.some((x) => x.a.active && x.d.active && onAtSite(offs, s.id, x.a.id, x.d.id));
  }).map((s) => s.id));
}

/** The same for site-months. */
export async function allowedPeriods(db: DB, tenantId: number, docKey: string, periodIds: number[]): Promise<number[]> {
  if (!periodIds.length) return [];
  const ps = await db.select({ id: periods.id, siteId: periods.siteId, state: sites.stateName }).from(periods).innerJoin(sites, eq(sites.id, periods.siteId)).where(and(eq(periods.tenantId, tenantId), inArray(periods.id, periodIds)));
  const ok = await allowedSites(db, tenantId, docKey, ps.map((p) => ({ id: p.siteId, state: p.state })));
  return ps.filter((p) => ok.has(p.siteId)).map((p) => p.id);
}

/** Active sites with how many of their documents are on (for the Setup step). */
export async function siteSummary(db: DB, tenantId: number, siteIds: number[] | null) {
  const list = await db.select({ id: sites.id, code: sites.siteCode, name: sites.siteName, state: sites.stateName }).from(sites)
    .where(and(eq(sites.tenantId, tenantId), eq(sites.status, "Active"), siteIds ? inArray(sites.id, siteIds.length ? siteIds : [-1]) : undefined)).orderBy(sites.siteCode);
  if (!list.length) return [];
  const [using, offs] = await Promise.all([listActs(db, tenantId), siteOffs(db, tenantId)]);
  return list.map((s) => {
    const docs = using.filter((x) => actCovers(x.act, s.state)).flatMap((x) => x.docs.map((d) => onAtSite(offs, s.id, x.act.id, d.id)));
    return { ...s, total: docs.length, on: docs.filter(Boolean).length };
  });
}
