/**
 * Step 5: the statutory section. The Tamil Nadu starting library, template registers, the history of generated
 * documents, company and central acts, offers, choices, assigning and publishing. DB part needs TEST_DATABASE_URL.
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
  assignAct, centralOffers, chooseCentralAct, ensureCompanyActs, ensureLibrary, getAct, listActs, listGenerated, logGenerated, offerAct, publishActs,
  removeAct, saveAct, saveActDoc, statutoryCounts, templateDoc, type DocInput,
} from "@/lib/services/statutory";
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

  it("gives a company the starting set once", async () => {
    await ensureCompanyActs(db, tid);
    await ensureCompanyActs(db, tid);
    const list = await listActs(db, tid);
    expect(list).toHaveLength(12);
    expect(list.flatMap((x) => x.docs)).toHaveLength(32);
    expect(list.every((x) => x.act.centralId && !x.act.verified)).toBe(true);
    const c = await statutoryCounts(db, tid);
    expect(c).toMatchObject({ acts: 12, docs: 32, notVerified: 44, byKind: { builtin: 17, template: 7, file: 2, reference: 6 } });
    expect(await listActs(db, platformId)).toHaveLength(12);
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
    expect(await templateDoc(db, other, "tn-mw-wages")).toBeNull();
    expect("error" in (await buildDocument(db, other, { doc: "tn-mw-wages", periods: String(p.id) }))).toBe(true);
  });

  it("keeps a history per site and month, and shows a Site HR only their sites", async () => {
    const pers = await db.select({ p: schema.periods, s: schema.sites }).from(schema.periods).innerJoin(schema.sites, eq(schema.sites.id, schema.periods.siteId)).where(eq(schema.periods.tenantId, tid));
    const [a, b] = pers;
    const u = { id: 1, name: "HR One", tenantId: tid };
    await logGenerated(db, u, { docKey: "wage-register", title: "Register of wages", formNo: "Form XXVII", format: "pdf", periodIds: [a.p.id], query: { periods: String(a.p.id) } });
    await logGenerated(db, u, { docKey: "wage-register", title: "Register of wages", format: "xlsx", periodIds: [a.p.id, b.p.id], query: { periods: `${a.p.id},${b.p.id}` } });
    const all = await listGenerated(db, tid);
    expect(all).toHaveLength(2);
    expect(all[1].label).toContain(a.s.siteCode);
    expect(all[1].query).toBe(`periods=${a.p.id}`);
    expect(await listGenerated(db, tid, { scopeSites: [a.s.id], userId: 99 })).toHaveLength(1); // the two-site one is hidden
    expect(await listGenerated(db, tid, { scopeSites: [b.s.id], userId: 99 })).toHaveLength(0);
    expect(await listGenerated(db, tid, { scopeSites: [b.s.id], userId: 1 })).toHaveLength(2); // their own
    expect(await listGenerated(db, tid, { month: `${a.p.year}-${String(a.p.month).padStart(2, "0")}` })).toHaveLength(2);
    expect(await listGenerated(db, tid, { month: "2001-01" })).toHaveLength(0);
    expect(await listGenerated(db, other)).toHaveLength(0);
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
    await ensureCompanyActs(db, other);
    const actId = await saveAct(db, platformId, null, { code: "tn-factories", name: "Factories Act, 1948 and Tamil Nadu Factories Rules, 1950", shortName: "Factories", stateName: "Tamil Nadu", level: "Central Act", covers: "Health, safety, welfare", appliesTo: "Factories", verified: false, active: true });
    await saveActDoc(db, platformId, actId, null, doc());
    expect((await centralOffers(db, tid)).offered.map((o) => o.act.code)).toEqual(["tn-factories"]);

    expect(await offerAct(db, actId)).toBe(2);
    expect(await offerAct(db, actId)).toBe(0); // told once
    expect((await listNotifications(db, tid))[0].title).toBe("New act available: Factories");

    const [owner] = await db.select().from(schema.users).where(and(eq(schema.users.tenantId, tid), eq(schema.users.role, "owner")));
    expect(await chooseCentralAct(db, tid, actId, "declined", owner.id)).toBeNull();
    let o = await centralOffers(db, tid);
    expect(o.offered).toHaveLength(0);
    expect(o.declined.map((x) => x.act.id)).toEqual([actId]);
    const mine = await chooseCentralAct(db, tid, actId, "added", owner.id);
    const got = await getAct(db, tid, mine!);
    expect(got!.act.centralId).toBe(actId);
    expect(got!.docs.map((x) => x.code)).toEqual(["tn-fact-adults"]);
    o = await centralOffers(db, tid);
    expect(o.offered.length + o.declined.length).toBe(0);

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
