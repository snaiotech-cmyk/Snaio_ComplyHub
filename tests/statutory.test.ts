/**
 * The statutory section: the master (six states, the central set, the Labour Codes), Setup switches, the monthly
 * tracker, template registers, the archive of generated documents, central acts, offers, assigning and publishing. DB part needs TEST_DATABASE_URL.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import type postgres from "postgres";
import * as schema from "@/lib/db/schema";
import type { DB } from "@/lib/db";
import { getDocDef } from "@/lib/docs";
import { featureForPath } from "@/lib/plans";
import { buildDocument } from "@/lib/registers/load";
import { roleAllowsPath } from "@/lib/roles";
import { listNotifications } from "@/lib/services/notify";
import {
  addStateActs, assignAct, centralOffers, chooseCentralAct, dueIn, ensureCompanyActs, ensureLibrary, getAct, listActs, listGenerated, logGenerated, monthTracker, offerAct, publishActs,
  removeAct, saveAct, saveActDoc, setActOn, setDocOn, setupView, statutoryCounts, templateDoc, type DocInput,
} from "@/lib/services/statutory";
import { FULL_STATES, isLabourCode, LIBRARY, libraryStateFor } from "@/lib/statutory-library";
import { docCodeProblem, FIELDS, FILE_KEYS, templateProblem, TN_LIBRARY } from "@/lib/statutory";
import { createCompany } from "@/lib/tenant-setup";
import { decemberCompany, freshDb, testUrl } from "./helpers/db";

describe("Tamil Nadu starting library", () => {
  it("has 12 acts and 32 documents with unique codes", () => {
    expect(TN_LIBRARY).toHaveLength(12);
    const docs = TN_LIBRARY.flatMap((a) => a.docs);
    expect(docs).toHaveLength(32);
    expect(new Set(TN_LIBRARY.map((a) => a.code)).size).toBe(12);
    expect(new Set(docs.map((d) => d.code)).size).toBe(32);
  });

  it("points every document at something that exists", () => {
    for (const d of TN_LIBRARY.flatMap((a) => a.docs)) {
      if (d.kind === "builtin") expect(getDocDef(d.builderKey!), d.code).toBeTruthy();
      if (d.kind === "file") expect(FILE_KEYS[d.fileKey!], d.code).toBeTruthy();
      if (d.kind === "template") {
        expect(templateProblem(d.template!), d.code).toBeNull();
        expect(docCodeProblem(d.code), d.code).toBeNull();
      }
      if (d.kind === "reference") expect(d.howTo, d.code).toBeTruthy();
    }
    expect(TN_LIBRARY.find((a) => a.code === "tn-clra")!.docs.find((d) => d.code === "wage-register")!.formNo).toBe("Form XXVII");
  });

  it("checks codes and templates", () => {
    expect(docCodeProblem("wage-register")).toMatch(/built-in/);
    expect(docCodeProblem("pack")).toMatch(/built-in/);
    expect(docCodeProblem("Bad Code")).toMatch(/small letters/);
    expect(templateProblem({ columns: [], perSite: true, orientation: "landscape", totals: true })).toMatch(/at least one/);
    expect(templateProblem({ columns: ["nope"], perSite: true, orientation: "landscape", totals: true })).toMatch(/Unknown/);
    expect(templateProblem({ columns: ["name"], perSite: true, orientation: "landscape", totals: true, onlyWhere: "name" })).toMatch(/number column/);
    expect(Object.keys(FIELDS).length).toBeGreaterThan(40);
  });

  it("has the full sets for South India and Puducherry, the central set and the Labour Codes", () => {
    for (const st of FULL_STATES) {
      const acts = LIBRARY.filter((a) => a.stateName === st);
      expect(acts.length, st).toBeGreaterThanOrEqual(12);
      for (const short of ["CLRA", "Minimum Wages", "Payment of Wages", "EPF", "ESI", "Bonus", "Gratuity", "Maternity Benefit", "Shops and Establishments"]) {
        expect(acts.some((a) => a.shortName === short), `${st} ${short}`).toBe(true);
      }
    }
    expect(LIBRARY.filter((a) => a.stateName === "Central" && !isLabourCode(a.level))).toHaveLength(9);
    expect(LIBRARY.filter((a) => isLabourCode(a.level)).map((a) => a.code)).toEqual(["lc-wages", "lc-ss", "lc-osh", "lc-ir"]);
    // codes are unique across the whole master (a company can hold several states)
    const docs = LIBRARY.flatMap((a) => a.docs);
    expect(new Set(LIBRARY.map((a) => a.code)).size).toBe(LIBRARY.length);
    expect(new Set(docs.map((d) => d.code)).size).toBe(docs.length);
    for (const d of docs) {
      if (d.kind === "builtin") expect(getDocDef(d.builderKey!), d.code).toBeTruthy();
      if (d.kind === "file") expect(FILE_KEYS[d.fileKey!], d.code).toBeTruthy();
      if (d.kind === "template") { expect(templateProblem(d.template!), d.code).toBeNull(); expect(docCodeProblem(d.code), d.code).toBeNull(); }
      if (d.kind === "reference") expect(d.howTo, d.code).toBeTruthy();
      expect(d.formNo, d.code).not.toMatch(/confirm|verif/i);
    }
    expect(LIBRARY.find((a) => a.code === "ka-mw")!.docs[0]).toMatchObject({ formNo: "Form T", title: "Combined muster roll-cum-register of wages" });
    expect(libraryStateFor("Karnataka")).toBe("Karnataka");
    expect(libraryStateFor("Maharashtra")).toBe("Central");
  });

  it("knows which month a document is due in", () => {
    expect(dueIn("Monthly", 5)).toBe(true);
    expect([1, 7].every((m) => dueIn("Half-yearly", m))).toBe(true);
    expect(dueIn("Half-yearly", 3)).toBe(false);
    expect(dueIn("Yearly", 1)).toBe(true);
    expect(dueIn("On joining", 1)).toBe(false);
  });

  it("opens Statutory to every role and every plan", () => {
    expect(featureForPath("/statutory")).toBeNull();
    for (const r of ["sitehr", "division"]) {
      expect(roleAllowsPath(r, "/statutory")).toBe(true);
      expect(roleAllowsPath(r, "/statutory/documents/4")).toBe(true);
      expect(roleAllowsPath(r, "/statutory/history")).toBe(true);
    }
  });
});

const d = testUrl ? describe : describe.skip;

const doc = (over: Partial<DocInput> = {}): DocInput => ({
  code: "tn-fact-adults", formNo: "Form 12", title: "Register of adult workers", ruleRef: "Rule 103", frequency: "Monthly", due: "", kind: "template", builderKey: "", fileKey: "",
  template: { columns: ["name", "designation", "worked"], perSite: true, orientation: "landscape", totals: true }, howTo: "", verified: false, active: true, ...over,
});

d("statutory library on Postgres", () => {
  let client: postgres.Sql;
  let db: DB;
  let tid: number;
  let other: number;
  let platformId: number;

  beforeAll(async () => {
    ({ client, db } = await freshDb());
    tid = await decemberCompany(db);
    other = (await createCompany(db, { companyName: "Other Co", ownerName: "O", ownerEmail: "o@other.test", passwordHash: "x" })).tenant.id;
    platformId = await ensureLibrary(db);
  }, 120_000);
  afterAll(async () => { await client?.end(); });

  it("gives each state the company has sites in its standard acts, switched on, once", async () => {
    await ensureCompanyActs(db, tid);
    await ensureCompanyActs(db, tid);
    const list = await listActs(db, tid);
    const states = [...new Set(list.map((x) => x.act.stateName))].sort();
    // the pack's sites: AP, KA, KL, TN, TS in full and Maharashtra under the central acts
    expect(states).toEqual(["Andhra Pradesh", "Central", "Karnataka", "Kerala", "Tamil Nadu", "Telangana"]);
    const expected = LIBRARY.filter((a) => states.includes(a.stateName) && !isLabourCode(a.level));
    expect(list).toHaveLength(expected.length);
    expect(list.flatMap((x) => x.docs)).toHaveLength(expected.flatMap((a) => a.docs).length);
    expect(list.every((x) => x.act.centralId && !isLabourCode(x.act.level))).toBe(true);
    expect((await statutoryCounts(db, tid)).acts).toBe(expected.length);
    expect(await listActs(db, platformId)).toHaveLength(LIBRARY.length);
    // a company without sites gets nothing until it picks a state
    await ensureCompanyActs(db, other);
    expect(await listActs(db, other)).toHaveLength(0);
  });

  it("switches acts and documents on and off in Setup, and adds a state's acts", async () => {
    const [owner] = await db.select().from(schema.users).where(and(eq(schema.users.tenantId, tid), eq(schema.users.role, "owner")));
    const view = await setupView(db, tid);
    const ka = view.states.find((s) => s.state === "Karnataka")!;
    expect(ka.sitesHere).toContain("Karnataka");
    expect(ka.acts.every((a) => a.on)).toBe(true);
    expect(view.codes.every((c) => !c.on)).toBe(true);
    expect(view.available).toEqual(["Puducherry"]);
    const pt = ka.acts.find((a) => a.central.code === "ka-pt")!;
    await setActOn(db, tid, pt.central.id, false, owner.id);
    await ensureCompanyActs(db, tid); // switched off stays off
    expect((await listActs(db, tid)).some((x) => x.act.code === "ka-pt")).toBe(false);
    await setActOn(db, tid, pt.central.id, true, owner.id);
    expect((await listActs(db, tid)).some((x) => x.act.code === "ka-pt")).toBe(true);
    // a Labour Code on, then off again
    const wages = view.codes.find((c) => c.central.code === "lc-wages")!;
    await setActOn(db, tid, wages.central.id, true, owner.id);
    expect((await listActs(db, tid)).find((x) => x.act.code === "lc-wages")!.docs.map((d) => d.formNo)).toEqual(["Form I", "Form IV", "Form IX", "Form V"]);
    await setActOn(db, tid, wages.central.id, false, owner.id);
    // one document off
    const formT = (await listActs(db, tid)).flatMap((x) => x.docs).find((d) => d.code === "ka-form-t")!;
    await setDocOn(db, tid, formT.id, false);
    expect((await listActs(db, tid)).flatMap((x) => x.docs).some((d) => d.code === "ka-form-t")).toBe(false);
    await setDocOn(db, tid, formT.id, true);
    // Basic-style company without sites: pick Tamil Nadu
    expect(await addStateActs(db, other, "Tamil Nadu", 1)).toBe(13);
    expect((await setupView(db, other)).states.map((s) => s.state)).toEqual(["Tamil Nadu"]);
  });

  it("tracks the month: what is due and what was generated, per state", async () => {
    const t0 = await monthTracker(db, tid, 2026, 12, null);
    expect(t0.sites).toBe(6);
    expect(t0.due).toBeGreaterThan(50);
    const kaWages = t0.rows.find((r) => r.doc.code === "ka-form-t")!;
    expect(kaWages).toMatchObject({ state: "Karnataka", siteCount: 1, done: false, due: true });
    const [{ id: kaPid }] = await db.select({ id: schema.periods.id }).from(schema.periods).innerJoin(schema.sites, eq(schema.sites.id, schema.periods.siteId))
      .where(and(eq(schema.periods.tenantId, tid), eq(schema.sites.stateName, "Karnataka")));
    expect(kaWages.periodIds).toEqual([kaPid]);
    await logGenerated(db, { id: 1, name: "HR", tenantId: tid }, { docKey: "ka-form-t", title: "Form T", format: "pdf", periodIds: [kaPid], query: {} });
    const t1 = await monthTracker(db, tid, 2026, 12, null);
    expect(t1.rows.find((r) => r.doc.code === "ka-form-t")!.done).toBe(true);
    expect(t1.done).toBe(t0.done + 1);
    // Quick Generate (no site-months) is kept by wage month
    await logGenerated(db, { id: 1, name: "HR", tenantId: other }, { docKey: "wage-register", title: "Register of wages", format: "view", periodIds: [], months: ["2026-12"], query: {} });
    const q = await monthTracker(db, other, 2026, 12, null);
    expect(q.rows.find((r) => r.key === "wage-register")!.done).toBe(true);
    expect(await listGenerated(db, other, { month: "2026-12" })).toHaveLength(1);
    expect(await listGenerated(db, other, { month: "2026-11" })).toHaveLength(0);
  });

  it("builds a template register from the month's payroll", async () => {
    const [{ p }] = await db.select({ p: schema.periods }).from(schema.periods).where(eq(schema.periods.tenantId, tid)).limit(1);
    const r = await buildDocument(db, tid, { doc: "tn-mw-wages", periods: String(p.id) });
    if ("error" in r) throw new Error(r.error);
    expect(r.unverified).toBe(true);
    const s = r.model.sections[0];
    expect(s.formNo).toBe("Form X");
    expect(s.subtitle).toContain("Minimum Wages Act, 1948");
    expect(s.meta?.[0][0]).toBe("Name and address of contractor");
    const recs = await db.select().from(schema.payrollRecords).where(eq(schema.payrollRecords.periodId, p.id));
    expect(s.table!.rows).toHaveLength(recs.length);
    const netCol = s.table!.columns.findIndex((c) => c.label === "Net wages paid");
    expect(s.table!.footer![netCol]).toBeCloseTo(recs.reduce((t, x) => t + x.netPay, 0), 2);
    // only rows with a fine: none this month
    const fines = await buildDocument(db, tid, { doc: "tn-pw-fines", periods: String(p.id) });
    if ("error" in fines) throw new Error(fines.error);
    expect(fines.model.sections[0].table!.rows).toHaveLength(0);
    expect(fines.model.sections[0].table!.empty).toMatch(/nil fines/);
    // not another company's template
    expect(await templateDoc(db, other, "ka-form-t")).toBeNull(); // the other company has no Karnataka acts
    // the other company has its own copy now, but never sees this company's months
    const leak = await buildDocument(db, other, { doc: "tn-mw-wages", periods: String(p.id) });
    expect("error" in leak || leak.model.sections.every((x) => !x.table?.rows.length)).toBe(true);
  });

  it("keeps a history per site and month, and shows a Site HR only their sites", async () => {
    const pers = await db.select({ p: schema.periods, s: schema.sites }).from(schema.periods).innerJoin(schema.sites, eq(schema.sites.id, schema.periods.siteId)).where(eq(schema.periods.tenantId, tid));
    const [a, b] = pers;
    const u = { id: 1, name: "HR One", tenantId: tid };
    await logGenerated(db, u, { docKey: "wage-register", title: "Register of wages", formNo: "Form XXVII", format: "pdf", periodIds: [a.p.id], query: { periods: String(a.p.id) } });
    await logGenerated(db, u, { docKey: "wage-register", title: "Register of wages", format: "xlsx", periodIds: [a.p.id, b.p.id], query: { periods: `${a.p.id},${b.p.id}` } });
    const all = await listGenerated(db, tid, { docKey: "wage-register" });
    expect(all).toHaveLength(2);
    expect(all[1].label).toContain(a.s.siteCode);
    expect(all[1].query).toBe(`periods=${a.p.id}`);
    const wr = { docKey: "wage-register" };
    expect(await listGenerated(db, tid, { ...wr, scopeSites: [a.s.id], userId: 99 })).toHaveLength(1); // the two-site one is hidden
    expect(await listGenerated(db, tid, { ...wr, scopeSites: [b.s.id], userId: 99 })).toHaveLength(0);
    expect(await listGenerated(db, tid, { ...wr, scopeSites: [b.s.id], userId: 1 })).toHaveLength(2); // their own
    expect(await listGenerated(db, tid, { ...wr, month: `${a.p.year}-${String(a.p.month).padStart(2, "0")}` })).toHaveLength(2);
    expect(await listGenerated(db, tid, { month: "2001-01" })).toHaveLength(0);
    expect(await listGenerated(db, other, wr)).toHaveLength(1); // its own Quick Generate copy only
  });

  it("lets a company add its own act and template register", async () => {
    const actId = await saveAct(db, tid, null, { code: "tn-factories", name: "Factories Act, 1948", shortName: "Factories", stateName: "Tamil Nadu", level: "Central Act", covers: "", appliesTo: "", verified: false, active: true });
    await expect(saveActDoc(db, tid, actId, null, doc({ code: "wage-register" }))).rejects.toThrow(/built-in/);
    await expect(saveActDoc(db, tid, actId, null, doc({ kind: "builtin", builderKey: "nope" }))).rejects.toThrow(/built-in format/);
    await expect(saveActDoc(db, tid, actId, null, doc({ template: { columns: [], perSite: true, orientation: "landscape", totals: true } }))).rejects.toThrow(/column/);
    const docId = await saveActDoc(db, tid, actId, null, doc());
    expect(await templateDoc(db, tid, "tn-fact-adults")).toMatchObject({ formNo: "Form 12", actName: "Factories Act, 1948" });
    await saveActDoc(db, tid, actId, docId, doc({ active: false }));
    expect(await templateDoc(db, tid, "tn-fact-adults")).toBeNull();
    await expect(saveAct(db, tid, null, { code: "tn-factories", name: "x", shortName: "", stateName: "", level: "", covers: "", appliesTo: "", verified: false, active: true })).rejects.toThrow(/already/);
    expect(await removeAct(db, tid, actId)).toBe("deleted");
    expect(await getAct(db, tid, actId)).toBeNull();
  });

  it("offers a new central act; the Super Admin adds it or says not now", async () => {
    const actId = await saveAct(db, platformId, null, { code: "tn-factories", name: "Factories Act, 1948 and Tamil Nadu Factories Rules, 1950", shortName: "Factories", stateName: "Tamil Nadu", level: "Central Act", covers: "Health, safety, welfare", appliesTo: "Factories", verified: false, active: true });
    await saveActDoc(db, platformId, actId, null, doc());
    expect((await centralOffers(db, tid)).offered.map((o) => o.act.code)).toContain("tn-factories");

    expect(await offerAct(db, actId)).toBe(2);
    expect(await offerAct(db, actId)).toBe(0); // told once
    expect((await listNotifications(db, tid))[0].title).toBe("New act available: Factories");

    const [owner] = await db.select().from(schema.users).where(and(eq(schema.users.tenantId, tid), eq(schema.users.role, "owner")));
    expect(await chooseCentralAct(db, tid, actId, "declined", owner.id)).toBeNull();
    let o = await centralOffers(db, tid);
    expect(o.offered.some((x) => x.act.id === actId)).toBe(false);
    expect(o.declined.map((x) => x.act.id)).toContain(actId);
    const mine = await chooseCentralAct(db, tid, actId, "added", owner.id);
    const got = await getAct(db, tid, mine!);
    expect(got!.act.centralId).toBe(actId);
    expect(got!.docs.map((x) => x.code)).toEqual(["tn-fact-adults"]);
    o = await centralOffers(db, tid);
    expect([...o.offered, ...o.declined].some((x) => x.act.id === actId)).toBe(false);

    // the Developer Admin adds it for the other company directly
    expect(await assignAct(db, actId, [other], 1)).toBe(1);
    expect((await listActs(db, other)).some((x) => x.act.centralId === actId)).toBe(true);
    expect((await listNotifications(db, other))[0].title).toMatch(/Act added to your Statutory library/);
  });

  it("publishes central changes, leaving what a company changed", async () => {
    const [centralAct] = await db.select().from(schema.acts).where(and(eq(schema.acts.tenantId, platformId), eq(schema.acts.code, "tn-mw")));
    const [centralDoc] = await db.select().from(schema.actDocuments).where(and(eq(schema.actDocuments.tenantId, platformId), eq(schema.actDocuments.code, "tn-mw-wages")));
    // the company changes its copy of the overtime register; the other company leaves everything as it came
    const [mineOt] = await db.select().from(schema.actDocuments).where(and(eq(schema.actDocuments.tenantId, tid), eq(schema.actDocuments.code, "tn-mw-overtime")));
    await saveActDoc(db, tid, mineOt.actId, mineOt.id, { ...doc({ code: "tn-mw-overtime", title: "Our overtime register", formNo: "Form IV" }) });

    await db.update(schema.actDocuments).set({ formNo: "Form X (TN)" }).where(eq(schema.actDocuments.id, centralDoc.id));
    const [cot] = await db.select().from(schema.actDocuments).where(and(eq(schema.actDocuments.tenantId, platformId), eq(schema.actDocuments.code, "tn-mw-overtime")));
    await db.update(schema.actDocuments).set({ formNo: "Form IV (TN)" }).where(eq(schema.actDocuments.id, cot.id));
    await saveActDoc(db, platformId, centralAct.id, null, doc({ code: "tn-mw-annual", title: "Annual return", template: { columns: ["name", "gross"], perSite: false, orientation: "portrait", totals: true } }));

    const r = await publishActs(db);
    expect(r.docsAdded).toBe(2);
    expect(r.skipped).toBeGreaterThanOrEqual(1);
    const wages = async (t: number, code: string) => (await db.select().from(schema.actDocuments).where(and(eq(schema.actDocuments.tenantId, t), eq(schema.actDocuments.code, code))))[0];
    expect((await wages(tid, "tn-mw-wages")).formNo).toBe("Form X (TN)");
    expect((await wages(other, "tn-mw-wages")).formNo).toBe("Form X (TN)");
    expect((await wages(tid, "tn-mw-overtime")).title).toBe("Our overtime register"); // the company's change stays
    expect((await wages(other, "tn-mw-overtime")).formNo).toBe("Form IV (TN)");
    expect(await wages(tid, "tn-mw-annual")).toBeTruthy();
    expect((await publishActs(db)).docsAdded).toBe(0); // nothing more to do
  });

  it("switches off (not deletes) an act that came from the library", async () => {
    const [clra] = await db.select().from(schema.acts).where(and(eq(schema.acts.tenantId, other), eq(schema.acts.code, "tn-clra")));
    expect(await removeAct(db, other, clra.id)).toBe("off");
    expect((await listActs(db, other)).some((x) => x.act.id === clra.id)).toBe(false);
    expect((await listActs(db, other, { includeInactive: true })).some((x) => x.act.id === clra.id)).toBe(true);
  });
});
