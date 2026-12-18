/**
 * The acts library. The Developer Admin keeps the central library (the statutory master) in the platform tenant:
 * every act and document of Tamil Nadu, Karnataka, Kerala, Andhra Pradesh, Telangana and Puducherry, the central
 * set for other states, and the Labour Codes. A company gets the acts of every state it has sites in, switched on
 * (Labour Codes switched off); its Super Admin or Division Manager switches acts and documents on or off.
 * Changes to a central act reach the company copies the company has not changed ("Publish changes").
 */
import { and, asc, desc, eq, inArray, ne, sql } from "drizzle-orm";
import type { DB } from "../db";
import { actChoices, actDocuments, acts, generatedDocs, periods, sites, tenants } from "../db/schema";
import { isLabourCode, LIBRARY, libraryStateFor } from "../statutory-library";
import { DOC_KEYS, getDocDef } from "../docs";
import { monthLabel } from "../format";
import {
  docCodeProblem, DOC_KINDS, FILE_KEYS, FREQUENCIES, templateProblem, type DocKind, type DocTemplate, type TemplateDocDef,
} from "../statutory";
import { ensurePlatform, PLATFORM_STATUS } from "./central";
import { UserError } from "./monthly";
import { notifyCompany } from "./notify";

type Act = typeof acts.$inferSelect;
type ActDoc = typeof actDocuments.$inferSelect;
const ACT_FIELDS = ["code", "name", "shortName", "stateName", "level", "covers", "appliesTo", "source", "verified", "active", "sortOrder"] as const;
const DOC_FIELDS = ["code", "formNo", "title", "ruleRef", "frequency", "due", "kind", "builderKey", "fileKey", "template", "howTo", "verified", "active", "sortOrder"] as const;
const pick = <T extends Record<string, unknown>>(r: T, keys: readonly string[]) => Object.fromEntries(keys.map((k) => [k, r[k]]));
const same = (a: Record<string, unknown>, b: Record<string, unknown>, keys: readonly string[]) => keys.every((k) => JSON.stringify(a[k] ?? null) === JSON.stringify(b[k] ?? null));

/**
 * The central library (platform tenant). Acts and documents of the statutory master that are not there yet are
 * added (by code), so a new release of the master reaches an existing installation; nothing there is changed.
 */
export async function ensureLibrary(db: DB) {
  const platformId = await ensurePlatform(db);
  const haveActs = await db.select({ id: acts.id, code: acts.code }).from(acts).where(eq(acts.tenantId, platformId));
  const haveDocs = new Set((await db.select({ code: actDocuments.code }).from(actDocuments).where(eq(actDocuments.tenantId, platformId))).map((d) => d.code));
  const missingActs = LIBRARY.filter((a) => !haveActs.some((h) => h.code === a.code));
  const missingDocs = LIBRARY.some((a) => a.docs.some((d) => !haveDocs.has(d.code)));
  if (!missingActs.length && !missingDocs) return platformId;
  await db.transaction(async (tx) => {
    const t = tx as unknown as DB;
    await t.execute(sql`select pg_advisory_xact_lock(424243)`);
    const now = await t.select({ id: acts.id, code: acts.code }).from(acts).where(eq(acts.tenantId, platformId));
    const docCodes = new Set((await t.select({ code: actDocuments.code }).from(actDocuments).where(eq(actDocuments.tenantId, platformId))).map((d) => d.code));
    let order = 0;
    for (const a of LIBRARY) {
      order += 10;
      let id = now.find((h) => h.code === a.code)?.id;
      if (!id) {
        [{ id }] = await t.insert(acts).values({
          tenantId: platformId, code: a.code, name: a.name, shortName: a.shortName, stateName: a.stateName, level: a.level, covers: a.covers, appliesTo: a.appliesTo, source: a.source ?? "", sortOrder: order,
        }).returning({ id: acts.id });
      }
      const add = a.docs.map((d, i) => ({ d, i })).filter(({ d }) => !docCodes.has(d.code));
      if (add.length) await t.insert(actDocuments).values(add.map(({ d, i }) => ({
        tenantId: platformId, actId: id!, code: d.code, formNo: d.formNo, title: d.title, ruleRef: d.ruleRef ?? "", frequency: d.frequency, due: d.due ?? "",
        kind: d.kind, builderKey: d.builderKey ?? null, fileKey: d.fileKey ?? null, template: d.template ?? null, howTo: d.howTo ?? "", sortOrder: (i + 1) * 10,
      })));
      for (const { d } of add) docCodes.add(d.code);
    }
  });
  return platformId;
}

/** Copies a central act (and its documents) into a company and records the choice. Returns the company act id. */
async function copyAct(db: DB, central: Act, tenantId: number, by?: number) {
  const docs = await db.select().from(actDocuments).where(eq(actDocuments.actId, central.id));
  const [exists] = await db.select().from(acts).where(and(eq(acts.tenantId, tenantId), eq(acts.centralId, central.id)));
  let id = exists?.id;
  if (!exists) {
    // a company act with the same code (made by the company) keeps its own code
    const [clash] = await db.select({ id: acts.id }).from(acts).where(and(eq(acts.tenantId, tenantId), eq(acts.code, central.code)));
    const [row] = await db.insert(acts).values({ ...pick(central, ACT_FIELDS), code: clash ? `${central.code}-central` : central.code, tenantId, centralId: central.id, overridden: false } as typeof acts.$inferInsert).returning({ id: acts.id });
    id = row.id;
  } else if (!exists.active) {
    await db.update(acts).set({ active: true }).where(eq(acts.id, exists.id));
  }
  const mine = await db.select({ centralId: actDocuments.centralId, code: actDocuments.code }).from(actDocuments).where(eq(actDocuments.tenantId, tenantId));
  const linked = new Set(mine.map((d) => d.centralId));
  const codes = new Set(mine.map((d) => d.code));
  const add = docs.filter((d) => !linked.has(d.id)).map((d) => ({
    ...pick(d, DOC_FIELDS), code: codes.has(d.code) ? `${d.code}-central` : d.code, tenantId, actId: id!, centralId: d.id, overridden: false,
  }) as typeof actDocuments.$inferInsert);
  if (add.length) await db.insert(actDocuments).values(add);
  await db.insert(actChoices).values({ tenantId, centralActId: central.id, choice: "added", byUser: by ?? null })
    .onConflictDoUpdate({ target: [actChoices.tenantId, actChoices.centralActId], set: { choice: "added", byUser: by ?? null, at: new Date() } });
  return id!;
}

/** The states a company works in: its sites' states, plus states whose acts it switched on (Basic has no sites). */
export async function companyStates(db: DB, tenantId: number) {
  const siteStates = (await db.selectDistinct({ s: sites.stateName }).from(sites).where(eq(sites.tenantId, tenantId))).map((r) => r.s).filter(Boolean);
  const actStates = (await db.selectDistinct({ s: acts.stateName }).from(acts).where(and(eq(acts.tenantId, tenantId), eq(acts.active, true)))).map((r) => r.s);
  return { siteStates, all: [...new Set([...siteStates, ...actStates])] };
}

/**
 * Every visit: each state the company has sites in gets its standard acts from the master, switched on (sites in
 * other states get the central set). An act the company switched off, or one of the Labour Codes, is not added.
 */
export async function ensureCompanyActs(db: DB, tenantId: number) {
  const platformId = await ensureLibrary(db);
  const { siteStates } = await companyStates(db, tenantId);
  const want = [...new Set(siteStates.map(libraryStateFor))];
  if (!want.length) return;
  await addStandardActs(db, platformId, tenantId, want);
}

/** Copies the standard (not Labour Code) acts of these library states that the company has not decided on yet. */
async function addStandardActs(db: DB, platformId: number, tenantId: number, states: string[], by?: number) {
  const central = await db.select().from(acts).where(and(eq(acts.tenantId, platformId), eq(acts.active, true), inArray(acts.stateName, states))).orderBy(asc(acts.sortOrder), asc(acts.id));
  const todo = central.filter((a) => !isLabourCode(a.level));
  if (!todo.length) return 0;
  const decided = new Set((await db.select({ c: actChoices.centralActId }).from(actChoices).where(and(eq(actChoices.tenantId, tenantId), inArray(actChoices.centralActId, todo.map((a) => a.id))))).map((r) => r.c));
  let n = 0;
  for (const a of todo) if (!decided.has(a.id)) { await copyAct(db, a, tenantId, by); n++; }
  return n;
}

/** Setup: switch on every standard act of a state (for a company without sites there, e.g. on the Basic plan). */
export async function addStateActs(db: DB, tenantId: number, state: string, by: number) {
  const platformId = await ensureLibrary(db);
  const lib = libraryStateFor(state);
  const n = await addStandardActs(db, platformId, tenantId, [lib], by);
  // acts switched off before come back on too
  const central = await db.select({ id: acts.id, level: acts.level }).from(acts).where(and(eq(acts.tenantId, platformId), eq(acts.stateName, lib), eq(acts.active, true)));
  const ids = central.filter((a) => !isLabourCode(a.level)).map((a) => a.id);
  if (ids.length) await db.update(acts).set({ active: true, updatedAt: new Date() }).where(and(eq(acts.tenantId, tenantId), inArray(acts.centralId, ids), eq(acts.active, false)));
  return n;
}

/** Setup: switch a master act on (copied with its documents) or off for the company. */
export async function setActOn(db: DB, tenantId: number, centralActId: number, on: boolean, by: number) {
  const platformId = await ensureLibrary(db);
  const [central] = await db.select().from(acts).where(and(eq(acts.tenantId, platformId), eq(acts.id, centralActId)));
  if (!central) throw new UserError("Act not found.");
  if (on) return copyAct(db, central, tenantId, by);
  await db.update(acts).set({ active: false, updatedAt: new Date() }).where(and(eq(acts.tenantId, tenantId), eq(acts.centralId, centralActId)));
  await db.insert(actChoices).values({ tenantId, centralActId, choice: "declined", byUser: by })
    .onConflictDoUpdate({ target: [actChoices.tenantId, actChoices.centralActId], set: { choice: "declined", byUser: by, at: new Date() } });
  return null;
}

/** Setup: switch one of the company's documents on or off. */
export async function setDocOn(db: DB, tenantId: number, docId: number, on: boolean) {
  const [d] = await db.select({ id: actDocuments.id }).from(actDocuments).where(and(eq(actDocuments.tenantId, tenantId), eq(actDocuments.id, docId)));
  if (!d) throw new UserError("Document not found.");
  await db.update(actDocuments).set({ active: on }).where(eq(actDocuments.id, docId));
}

/** The master for the Setup step: per state, every act with the company's copy (if any) and its documents. */
export async function setupView(db: DB, tenantId: number) {
  const platformId = await ensureLibrary(db);
  const { siteStates, all } = await companyStates(db, tenantId);
  const libStates = [...new Set(all.map(libraryStateFor))];
  const central = await db.select().from(acts).where(and(eq(acts.tenantId, platformId), eq(acts.active, true))).orderBy(asc(acts.sortOrder), asc(acts.id));
  const mine = await db.select().from(acts).where(eq(acts.tenantId, tenantId));
  const myDocs = mine.length ? await db.select().from(actDocuments).where(and(eq(actDocuments.tenantId, tenantId), inArray(actDocuments.actId, mine.map((a) => a.id)))).orderBy(asc(actDocuments.sortOrder), asc(actDocuments.id)) : [];
  const cdocCount = central.length ? await db.select({ actId: actDocuments.actId, n: sql<number>`count(*)::int` }).from(actDocuments).where(inArray(actDocuments.actId, central.map((a) => a.id))).groupBy(actDocuments.actId) : [];
  const row = (c: Act) => {
    const copy = mine.find((m) => m.centralId === c.id) ?? null;
    return { central: c, copy, on: !!copy?.active, docs: copy ? myDocs.filter((d) => d.actId === copy.id) : [], docCount: cdocCount.find((x) => x.actId === c.id)?.n ?? 0 };
  };
  const states = libStates.filter((s) => central.some((c) => c.stateName === s && !isLabourCode(c.level))).map((s) => ({
    state: s, sitesHere: s === "Central" ? siteStates.filter((x) => libraryStateFor(x) === "Central") : siteStates.filter((x) => x === s),
    acts: central.filter((c) => c.stateName === s && !isLabourCode(c.level)).map(row),
  }));
  const codes = central.filter((c) => isLabourCode(c.level)).map(row);
  const own = mine.filter((m) => !m.centralId).map((m) => ({ act: m, docs: myDocs.filter((d) => d.actId === m.id) }));
  const available = [...new Set(central.filter((c) => !isLabourCode(c.level)).map((c) => c.stateName))].filter((s) => !libStates.includes(s));
  return { states, codes, own, available };
}

/** A company's acts with their documents. */
export async function listActs(db: DB, tenantId: number, opts: { includeInactive?: boolean } = {}) {
  const list = await db.select().from(acts).where(and(eq(acts.tenantId, tenantId), opts.includeInactive ? undefined : eq(acts.active, true))).orderBy(asc(acts.stateName), asc(acts.sortOrder), asc(acts.id));
  const docs = list.length ? await db.select().from(actDocuments).where(and(eq(actDocuments.tenantId, tenantId), inArray(actDocuments.actId, list.map((a) => a.id)),
    opts.includeInactive ? undefined : eq(actDocuments.active, true))).orderBy(asc(actDocuments.sortOrder), asc(actDocuments.id)) : [];
  return list.map((a) => ({ act: a, docs: docs.filter((d) => d.actId === a.id) }));
}

export async function getAct(db: DB, tenantId: number, id: number) {
  const [a] = await db.select().from(acts).where(and(eq(acts.tenantId, tenantId), eq(acts.id, id)));
  if (!a) return null;
  const docs = await db.select().from(actDocuments).where(eq(actDocuments.actId, a.id)).orderBy(asc(actDocuments.sortOrder), asc(actDocuments.id));
  return { act: a, docs };
}

export async function getActDoc(db: DB, tenantId: number, id: number) {
  const [r] = await db.select({ d: actDocuments, a: acts }).from(actDocuments).innerJoin(acts, eq(acts.id, actDocuments.actId))
    .where(and(eq(actDocuments.tenantId, tenantId), eq(actDocuments.id, id)));
  return r ?? null;
}

/** A company's active template document by its code (for /api/docs/<code>), ready for the template builder. */
export async function templateDoc(db: DB, tenantId: number, code: string): Promise<TemplateDocDef | null> {
  if (DOC_KEYS.includes(code)) return null;
  const [r] = await db.select({ d: actDocuments, a: acts }).from(actDocuments).innerJoin(acts, eq(acts.id, actDocuments.actId))
    .where(and(eq(actDocuments.tenantId, tenantId), eq(actDocuments.code, code), eq(actDocuments.kind, "template"), eq(actDocuments.active, true), eq(acts.active, true)));
  if (!r?.d.template) return null;
  return { code: r.d.code, title: r.d.title, formNo: r.d.formNo, actName: r.a.name, ruleRef: r.d.ruleRef, template: r.d.template };
}

/** Kept for older callers: the in-app expert check was removed (the app is tested as a whole before go-live). */
export async function templateVerified(db: DB, tenantId: number, code: string) {
  const [r] = await db.select({ d: actDocuments.verified, a: acts.verified }).from(actDocuments).innerJoin(acts, eq(acts.id, actDocuments.actId))
    .where(and(eq(actDocuments.tenantId, tenantId), eq(actDocuments.code, code)));
  return !!r && r.d && r.a;
}

// ------------------------------------------------------------------ add and change (company or central)

export interface ActInput { code: string; name: string; shortName: string; stateName: string; level: string; covers: string; appliesTo: string; source?: string; verified: boolean; active: boolean }
export interface DocInput {
  code: string; formNo: string; title: string; ruleRef: string; frequency: string; due: string; kind: string; builderKey: string; fileKey: string;
  template: DocTemplate | null; howTo: string; verified: boolean; active: boolean;
}

export async function saveAct(db: DB, tenantId: number, id: number | null, a: ActInput) {
  const v = { ...a, code: a.code.trim().toLowerCase(), name: a.name.trim(), shortName: a.shortName.trim(), stateName: a.stateName.trim() || "Central" };
  if (!/^[a-z0-9][a-z0-9-]{1,59}$/.test(v.code)) throw new UserError("Use 2-60 small letters, digits and dashes for the act code (for example tn-factories).");
  if (!v.name) throw new UserError("Enter the act's name.");
  const [clash] = await db.select({ id: acts.id }).from(acts).where(and(eq(acts.tenantId, tenantId), eq(acts.code, v.code), id ? ne(acts.id, id) : undefined));
  if (clash) throw new UserError("Another act already has this code.");
  if (id) {
    const [old] = await db.select().from(acts).where(and(eq(acts.tenantId, tenantId), eq(acts.id, id)));
    if (!old) throw new UserError("Act not found.");
    await db.update(acts).set({ ...v, overridden: old.centralId ? true : old.overridden, updatedAt: new Date() }).where(eq(acts.id, id));
    return id;
  }
  const [{ n }] = await db.select({ n: sql<number>`coalesce(max(${acts.sortOrder}), 0)::int` }).from(acts).where(eq(acts.tenantId, tenantId));
  const [row] = await db.insert(acts).values({ ...v, tenantId, sortOrder: n + 10 }).returning({ id: acts.id });
  return row.id;
}

function checkDoc(d: DocInput) {
  const kind = d.kind as DocKind;
  if (!DOC_KINDS.includes(kind)) throw new UserError("Pick what kind of document this is.");
  if (!d.title.trim()) throw new UserError("Enter the document's name.");
  if (!(FREQUENCIES as readonly string[]).includes(d.frequency)) throw new UserError("Pick how often it is due.");
  if (kind === "builtin" && !getDocDef(d.builderKey)) throw new UserError("Pick the built-in format.");
  if (kind === "file" && !FILE_KEYS[d.fileKey]) throw new UserError("Pick the file.");
  if (kind === "template") {
    if (!d.template) throw new UserError("Pick the columns.");
    const p = templateProblem(d.template);
    if (p) throw new UserError(p);
    const c = docCodeProblem(d.code);
    if (c) throw new UserError(c);
  } else if (!/^[a-z0-9][a-z0-9-]{1,59}$/.test(d.code)) throw new UserError("Use 2-60 small letters, digits and dashes for the document code.");
  return {
    code: d.code, formNo: d.formNo.trim(), title: d.title.trim(), ruleRef: d.ruleRef.trim(), frequency: d.frequency, due: d.due.trim(), kind,
    builderKey: kind === "builtin" ? d.builderKey : null, fileKey: kind === "file" ? d.fileKey : null, template: kind === "template" ? d.template : null,
    howTo: d.howTo.trim(), verified: d.verified, active: d.active,
  };
}

export async function saveActDoc(db: DB, tenantId: number, actId: number, id: number | null, d: DocInput) {
  const [act] = await db.select().from(acts).where(and(eq(acts.tenantId, tenantId), eq(acts.id, actId)));
  if (!act) throw new UserError("Act not found.");
  const v = checkDoc({ ...d, code: d.code.trim().toLowerCase() });
  const [clash] = await db.select({ id: actDocuments.id }).from(actDocuments).where(and(eq(actDocuments.tenantId, tenantId), eq(actDocuments.code, v.code), id ? ne(actDocuments.id, id) : undefined));
  if (clash) throw new UserError("Another document already has this code.");
  if (id) {
    const [old] = await db.select().from(actDocuments).where(and(eq(actDocuments.tenantId, tenantId), eq(actDocuments.id, id), eq(actDocuments.actId, actId)));
    if (!old) throw new UserError("Document not found.");
    await db.update(actDocuments).set({ ...v, overridden: old.centralId ? true : old.overridden }).where(eq(actDocuments.id, id));
    return id;
  }
  const [{ n }] = await db.select({ n: sql<number>`coalesce(max(${actDocuments.sortOrder}), 0)::int` }).from(actDocuments).where(eq(actDocuments.actId, actId));
  const [row] = await db.insert(actDocuments).values({ ...v, tenantId, actId, sortOrder: n + 10 }).returning({ id: actDocuments.id });
  return row.id;
}

/** Deletes an act the company (or the Developer Admin) made, or switches off one that came from the central library. */
export async function removeAct(db: DB, tenantId: number, id: number) {
  const [a] = await db.select().from(acts).where(and(eq(acts.tenantId, tenantId), eq(acts.id, id)));
  if (!a) throw new UserError("Act not found.");
  const used = await db.select({ n: sql<number>`count(*)::int` }).from(acts).where(eq(acts.centralId, a.id));
  if (a.centralId || used[0].n > 0) {
    await db.update(acts).set({ active: false, updatedAt: new Date() }).where(eq(acts.id, id));
    return "off" as const;
  }
  await db.delete(acts).where(eq(acts.id, id));
  return "deleted" as const;
}

// ------------------------------------------------------------------ central acts reaching companies

const companies = (db: DB, ids?: number[]) => db.select({ id: tenants.id, name: tenants.name }).from(tenants)
  .where(and(ne(tenants.status, PLATFORM_STATUS), ids ? inArray(tenants.id, ids.length ? ids : [-1]) : undefined));

/** Central acts a company has not decided on (offered) and the ones it said "not now" to. */
export async function centralOffers(db: DB, tenantId: number) {
  const platformId = await ensureLibrary(db);
  const central = await db.select().from(acts).where(and(eq(acts.tenantId, platformId), eq(acts.active, true))).orderBy(asc(acts.sortOrder));
  const choices = await db.select().from(actChoices).where(eq(actChoices.tenantId, tenantId));
  const have = new Set((await db.select({ c: acts.centralId }).from(acts).where(and(eq(acts.tenantId, tenantId), eq(acts.active, true)))).map((r) => r.c));
  const docCount = central.length ? await db.select({ actId: actDocuments.actId, n: sql<number>`count(*)::int` }).from(actDocuments)
    .where(and(inArray(actDocuments.actId, central.map((a) => a.id)), eq(actDocuments.active, true))).groupBy(actDocuments.actId) : [];
  const withDocs = central.filter((a) => !have.has(a.id)).map((a) => ({ act: a, docs: docCount.find((d) => d.actId === a.id)?.n ?? 0, choice: choices.find((c) => c.centralActId === a.id)?.choice ?? null }));
  return { offered: withDocs.filter((x) => x.choice !== "declined" && x.choice !== "added"), declined: withDocs.filter((x) => x.choice === "declined" || x.choice === "added") };
}

/** The company's Super Admin adds a central act ("added") or says not now ("declined"). */
export async function chooseCentralAct(db: DB, tenantId: number, centralActId: number, choice: "added" | "declined", by: number) {
  const platformId = await ensureLibrary(db);
  const [central] = await db.select().from(acts).where(and(eq(acts.tenantId, platformId), eq(acts.id, centralActId), eq(acts.active, true)));
  if (!central) throw new UserError("That act is no longer offered.");
  if (choice === "added") return copyAct(db, central, tenantId, by);
  await db.insert(actChoices).values({ tenantId, centralActId, choice, byUser: by })
    .onConflictDoUpdate({ target: [actChoices.tenantId, actChoices.centralActId], set: { choice, byUser: by, at: new Date() } });
  return null;
}

/** Developer Admin: tells companies a central act is available (once per company); they choose to add it. */
export async function offerAct(db: DB, centralActId: number, tenantIds?: number[]) {
  const platformId = await ensureLibrary(db);
  const [a] = await db.select().from(acts).where(and(eq(acts.tenantId, platformId), eq(acts.id, centralActId)));
  if (!a) throw new UserError("Act not found.");
  let sent = 0;
  for (const c of await companies(db, tenantIds)) {
    const [has] = await db.select({ id: acts.id }).from(acts).where(and(eq(acts.tenantId, c.id), eq(acts.centralId, a.id), eq(acts.active, true)));
    if (has) continue;
    if (await notifyCompany(db, c.id, {
      kind: "act", title: `New act available: ${a.shortName || a.name}`, link: "/statutory#offers", dedupeKey: `act-offer-${a.id}-${c.id}`,
      body: `${a.name}\n${a.covers}\nOpen Statutory to add it to your company, or choose "Not now".`,
    })) sent++;
  }
  return sent;
}

/** Developer Admin: adds a central act straight into chosen companies and tells them. */
export async function assignAct(db: DB, centralActId: number, tenantIds: number[], by: number) {
  const platformId = await ensureLibrary(db);
  const [a] = await db.select().from(acts).where(and(eq(acts.tenantId, platformId), eq(acts.id, centralActId)));
  if (!a) throw new UserError("Act not found.");
  const list = await companies(db, tenantIds);
  if (!list.length) throw new UserError("Tick the companies to add it to.");
  for (const c of list) {
    await copyAct(db, a, c.id, by);
    await notifyCompany(db, c.id, { kind: "act", title: `Act added to your Statutory library: ${a.shortName || a.name}`, body: a.name, link: "/statutory", dedupeKey: `act-assign-${a.id}-${c.id}-${Date.now()}` });
  }
  return list.length;
}

/**
 * Developer Admin: pushes changes of central acts and documents to company copies the company has not changed,
 * adds new documents of acts the company has, and switches off copies of documents removed centrally.
 */
export async function publishActs(db: DB) {
  const platformId = await ensureLibrary(db);
  const central = await db.select().from(acts).where(eq(acts.tenantId, platformId));
  const cdocs = central.length ? await db.select().from(actDocuments).where(eq(actDocuments.tenantId, platformId)) : [];
  const out = { acts: 0, docsUpdated: 0, docsAdded: 0, docsRetired: 0, actsOff: 0, skipped: 0 };
  const copies = await db.select().from(acts).where(and(ne(acts.tenantId, platformId), sql`${acts.centralId} is not null`));
  // "active" is not copied as a field: a company's own switch-off stays; a switch-off by ComplyHub reaches everyone
  const actKeys = ACT_FIELDS.filter((k) => k !== "code" && k !== "active" && k !== "sortOrder");
  const docKeys = DOC_FIELDS.filter((k) => k !== "code" && k !== "active");
  for (const copy of copies) {
    const c = central.find((x) => x.id === copy.centralId);
    if (!c) continue;
    if (!c.active) {
      if (copy.active) { await db.update(acts).set({ active: false, updatedAt: new Date() }).where(eq(acts.id, copy.id)); out.actsOff++; }
      continue;
    }
    if (copy.overridden) out.skipped++;
    else if (!same(copy, c, actKeys)) {
      await db.update(acts).set({ ...pick(c, actKeys), updatedAt: new Date() } as never).where(eq(acts.id, copy.id));
      out.acts++;
    }
    const mine = await db.select().from(actDocuments).where(eq(actDocuments.actId, copy.id));
    const codes = new Set((await db.select({ code: actDocuments.code }).from(actDocuments).where(eq(actDocuments.tenantId, copy.tenantId))).map((r) => r.code));
    for (const d of cdocs.filter((x) => x.actId === c.id)) {
      const m = mine.find((x) => x.centralId === d.id);
      if (!m) {
        if (!d.active) continue;
        await db.insert(actDocuments).values({ ...pick(d, DOC_FIELDS), code: codes.has(d.code) ? `${d.code}-central` : d.code, tenantId: copy.tenantId, actId: copy.id, centralId: d.id, overridden: false } as typeof actDocuments.$inferInsert);
        out.docsAdded++;
        continue;
      }
      if (!d.active && m.active) { await db.update(actDocuments).set({ active: false }).where(eq(actDocuments.id, m.id)); out.docsRetired++; continue; }
      if (m.overridden) out.skipped++;
      else if (!same(m, d, docKeys)) {
        await db.update(actDocuments).set(pick(d, docKeys) as never).where(eq(actDocuments.id, m.id));
        out.docsUpdated++;
      }
    }
    for (const m of mine.filter((x) => x.centralId && x.active && !cdocs.some((d) => d.id === x.centralId))) {
      await db.update(actDocuments).set({ active: false }).where(eq(actDocuments.id, m.id));
      out.docsRetired++;
    }
  }
  return out;
}

/** Developer Admin: how many companies have each central act, and how many were offered it. */
export async function centralUptake(db: DB) {
  const platformId = await ensureLibrary(db);
  const rows = await db.select({ centralActId: actChoices.centralActId, choice: actChoices.choice, n: sql<number>`count(*)::int` }).from(actChoices).groupBy(actChoices.centralActId, actChoices.choice);
  const [{ n: total }] = await db.select({ n: sql<number>`count(*)::int` }).from(tenants).where(ne(tenants.status, PLATFORM_STATUS));
  return { platformId, total, get: (id: number, choice: string) => rows.find((r) => r.centralActId === id && r.choice === choice)?.n ?? 0 };
}

// ------------------------------------------------------------------ generated documents history

export interface GenLog {
  docKey: string; title: string; formNo?: string; format: "view" | "pdf" | "xlsx" | "zip" | "file" | "csv"; periodIds: number[]; query: Record<string, string | undefined>; label?: string;
  /** wage months (yyyy-mm) when there are no site-months (Quick Generate) */
  months?: string[];
}

/** Records a generated document. The label says which months and sites it covers. */
export async function logGenerated(db: DB, u: { id: number; name: string; tenantId: number }, g: GenLog) {
  let siteIds: number[] = [];
  let months = g.months ?? [];
  let label = g.label ?? "";
  if (g.periodIds.length) {
    const ps = await db.select({ y: periods.year, m: periods.month, siteId: periods.siteId, code: sites.siteCode }).from(periods).innerJoin(sites, eq(sites.id, periods.siteId))
      .where(and(eq(periods.tenantId, u.tenantId), inArray(periods.id, g.periodIds.slice(0, 500))));
    siteIds = [...new Set(ps.map((p) => p.siteId))];
    months = [...new Set([...months, ...ps.map((p) => `${p.y}-${String(p.m).padStart(2, "0")}`)])].sort();
    if (!label) {
      const months = [...new Set(ps.sort((a, b) => a.y * 100 + a.m - (b.y * 100 + b.m)).map((p) => monthLabel(p.y, p.m, true)))];
      const codes = [...new Set(ps.map((p) => p.code))];
      label = `${months.length > 3 ? `${months[0]} to ${months[months.length - 1]}` : months.join(", ")} · ${codes.length > 4 ? `${codes.length} sites` : codes.join(", ")}`;
    }
  }
  const query = new URLSearchParams(Object.entries(g.query).filter(([k, v]) => v && k !== "format") as [string, string][]).toString();
  await db.insert(generatedDocs).values({
    tenantId: u.tenantId, userId: u.id, userName: u.name, docKey: g.docKey, title: g.title.slice(0, 300), formNo: (g.formNo ?? "").slice(0, 100), format: g.format,
    label: label.slice(0, 300), siteIds, periodIds: g.periodIds.slice(0, 500), months, query,
  });
}

/** History, newest first. A Site HR or Division Manager sees documents of their sites and the ones they made. */
export async function listGenerated(db: DB, tenantId: number, opts: { scopeSites?: number[] | null; userId?: number; docKey?: string; month?: string; limit?: number } = {}) {
  const scope = opts.scopeSites
    ? sql`(${generatedDocs.userId} = ${opts.userId ?? -1} or (jsonb_array_length(${generatedDocs.siteIds}) > 0 and not exists (
        select 1 from jsonb_array_elements_text(${generatedDocs.siteIds}) s where s::int <> all(${sql.raw(`ARRAY[${opts.scopeSites.length ? opts.scopeSites.map(Number).join(",") : "-1"}]::int[]`)}))))`
    : undefined;
  const month = opts.month && /^\d{4}-\d{2}$/.test(opts.month) ? sql`${generatedDocs.months} ? ${opts.month}` : undefined;
  return db.select().from(generatedDocs).where(and(eq(generatedDocs.tenantId, tenantId), scope, opts.docKey ? eq(generatedDocs.docKey, opts.docKey) : undefined, month))
    .orderBy(desc(generatedDocs.id)).limit(opts.limit ?? 300);
}

/** Counts for the Statutory overview: acts, documents and what was generated this month. */
export async function statutoryCounts(db: DB, tenantId: number, scopeSites?: number[] | null, userId?: number) {
  const list = await listActs(db, tenantId);
  const docs = list.flatMap((x) => x.docs);
  const start = new Date();
  start.setDate(1);
  start.setHours(0, 0, 0, 0);
  const recent = await listGenerated(db, tenantId, { scopeSites, userId, limit: 1000 });
  return {
    acts: list.length, docs: docs.length,
    generated: recent.filter((g) => g.createdAt >= start).length,
    byKind: Object.fromEntries(DOC_KINDS.map((k) => [k, docs.filter((d) => d.kind === k).length])) as Record<DocKind, number>,
  };
}

// ------------------------------------------------------------------ the monthly tracker (step 2 and 3 of the flow)

/** The history key of a document (what logGenerated records for it). */
export const docKeyOf = (d: { kind: string; builderKey: string | null; fileKey: string | null; code: string }) =>
  d.kind === "builtin" ? d.builderKey! : d.kind === "file" ? `file-${d.fileKey}` : d.code;

/** Whether a document is due in this wage month: monthly always, half-yearly returns in January and July, yearly ones in January. */
export function dueIn(frequency: string, month: number) {
  if (frequency === "Monthly") return true;
  if (frequency === "Half-yearly") return month === 1 || month === 7;
  if (frequency === "Yearly") return month === 1;
  return false;
}

export interface TrackRow {
  doc: ActDoc; act: Act; key: string; state: string; due: boolean;
  /** site-months of the act's state in this month (what the document is made from) */
  periodIds: number[]; siteCount: number;
  /** sites already covered by a generated copy this month (Quick Generate counts for every site) */
  doneSites: number; done: boolean; lastAt: Date | null; lastBy: string;
}

/**
 * Every switched-on document for one wage month: due or not, made from which site-months, and generated or not.
 * A Site HR or Division Manager sees their own sites.
 */
export async function monthTracker(db: DB, tenantId: number, year: number, month: number, scopeSites: number[] | null) {
  const ym = `${year}-${String(month).padStart(2, "0")}`;
  const list = (await listActs(db, tenantId)).filter((x) => !isLabourCode(x.act.level) || x.act.active);
  const ps = await db.select({ id: periods.id, siteId: periods.siteId, state: sites.stateName }).from(periods).innerJoin(sites, eq(sites.id, periods.siteId))
    .where(and(eq(periods.tenantId, tenantId), eq(periods.year, year), eq(periods.month, month), scopeSites ? inArray(periods.siteId, scopeSites.length ? scopeSites : [-1]) : undefined));
  const gen = await listGenerated(db, tenantId, { scopeSites, month: ym, limit: 2000 });
  const rows: TrackRow[] = [];
  for (const { act, docs } of list) {
    const mine = ps.filter((p) => (act.stateName === "Central" ? libraryStateFor(p.state) === "Central" || isLabourCode(act.level) : p.state === act.stateName));
    for (const d of docs) {
      if (d.kind === "reference") continue;
      const key = docKeyOf(d);
      const made = gen.filter((g) => g.docKey === key || (g.docKey === "pack" && d.kind === "builtin"));
      const covered = new Set(made.flatMap((g) => (g.siteIds as number[]).length ? (g.siteIds as number[]) : mine.map((p) => p.siteId)));
      const doneSites = mine.filter((p) => covered.has(p.siteId)).length;
      const quick = made.some((g) => !(g.siteIds as number[]).length);
      rows.push({
        doc: d, act, key, state: act.stateName, due: dueIn(d.frequency, month), periodIds: mine.map((p) => p.id), siteCount: mine.length,
        doneSites, done: made.length > 0 && (quick || !mine.length || doneSites === mine.length), lastAt: made[0]?.createdAt ?? null, lastBy: made[0]?.userName ?? "",
      });
    }
  }
  const due = rows.filter((r) => r.due);
  return { ym, rows, due: due.length, done: due.filter((r) => r.done).length, sites: new Set(ps.map((p) => p.siteId)).size };
}
