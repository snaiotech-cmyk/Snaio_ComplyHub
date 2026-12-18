/**
 * The Developer Admin's statutory master reaching companies: new acts (by state and all-India) on every plan, edits,
 * switching off and on again, what a company decided itself, and the notifications. Needs TEST_DATABASE_URL
 * except for the pure checks.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq, like } from "drizzle-orm";
import type postgres from "postgres";
import * as schema from "@/lib/db/schema";
import type { DB } from "@/lib/db";
import { listNotifications } from "@/lib/services/notify";
import { setTenantPlan } from "@/lib/services/plans";
import {
  addStateActs, changesNote, ensureCompanyActs, ensureLibrary, listActs, monthTracker, publishActs, publishAndNotify, saveAct, saveActDoc, setActOn, setDocOn, setupView, type ActInput, type DocInput,
} from "@/lib/services/statutory";
import { actCovers, ALL_INDIA, formState, libraryStateFor } from "@/lib/statutory-library";
import { createCompany } from "@/lib/tenant-setup";
import { decemberCompany, freshDb, testUrl } from "./helpers/db";

describe("which sites an act covers", () => {
  it("state, central, all-India and Labour Code acts", () => {
    const a = (stateName: string, level = "") => ({ stateName, level });
    expect(actCovers(a("Karnataka"), "Karnataka")).toBe(true);
    expect(actCovers(a("Karnataka"), "Kerala")).toBe(false);
    expect(actCovers(a("Central"), "Maharashtra")).toBe(true);
    expect(actCovers(a("Central"), "Kerala")).toBe(false);
    for (const s of ["Kerala", "Maharashtra"]) { expect(actCovers(a(ALL_INDIA), s)).toBe(true); expect(actCovers(a("Central", "Labour Code (x)"), s)).toBe(true); }
    expect(libraryStateFor(ALL_INDIA)).toBe(ALL_INDIA);
    expect([formState("Central"), formState(ALL_INDIA), formState("Kerala")]).toEqual([undefined, undefined, "Kerala"]);
  });
  it("writes the notification, or none", () => {
    const none = { newActs: [], actsOn: [], actsOff: [], docsNew: [], docsOn: [], docsOff: [], updated: [] };
    expect(changesNote(none)).toBeNull();
    expect(changesNote({ ...none, newActs: ["Gig Workers"] })!.title).toBe("New act added: Gig Workers");
    expect(changesNote({ ...none, docsOff: ["Form X (MW)"], updated: ["A", "A"] })!.body).toMatch(/Switched off: Form X \(MW\)\nUpdated: A\n/);
  });
});

const d = testUrl ? describe : describe.skip;
const act = (o: Partial<ActInput>): ActInput => ({ code: "x", name: "X Act", shortName: "X", stateName: "Tamil Nadu", level: "", covers: "", appliesTo: "", source: "", verified: false, active: true, ...o });
const doc = (code: string, o: Partial<DocInput> = {}): DocInput => ({
  code, formNo: "Form 1", title: `Register ${code}`, ruleRef: "", frequency: "Monthly", due: "", kind: "template", builderKey: "", fileKey: "", howTo: "", verified: false, active: true,
  template: { columns: ["name", "gross"], perSite: true, orientation: "landscape", totals: true }, ...o,
});

d("statutory master to companies on Postgres", () => {
  let client: postgres.Sql;
  let db: DB;
  let big: number; // sites in AP, KA, KL, TN, TS and Maharashtra
  let basic: number; // Basic plan, no sites, picked Tamil Nadu
  let empty: number; // just signed up
  let platform: number;
  const company = async (name: string) => (await createCompany(db, { companyName: name, ownerName: "O", ownerEmail: `${name}@x.example`, passwordHash: "x" })).tenant.id;
  const has = async (t: number, code: string) => (await listActs(db, t)).find((x) => x.act.code === code);
  const central = async (code: string) => (await db.select().from(schema.acts).where(and(eq(schema.acts.tenantId, platform), eq(schema.acts.code, code))))[0];
  const last = async (t: number) => (await listNotifications(db, t))[0];

  beforeAll(async () => {
    ({ client, db } = await freshDb());
    big = await decemberCompany(db);
    basic = await company("basic"); empty = await company("empty");
    await setTenantPlan(db, basic, { planCode: "basic" });
    platform = await ensureLibrary(db);
    await ensureCompanyActs(db, big);
    await addStateActs(db, basic, "Tamil Nadu", 1);
  }, 120_000);
  afterAll(async () => { await client?.end(); });

  it("publishing with no changes changes nobody and sends nothing", async () => {
    expect(await publishAndNotify(db)).toMatchObject({ newActs: 0, acts: 0, docsAdded: 0, companies: 0, told: 0 });
  });

  it("sends a new state act to companies of that state on every plan, once it has a document", async () => {
    const id = await saveAct(db, platform, null, act({ code: "tn-gig", name: "Tamil Nadu Gig Workers Act", shortName: "Gig Workers" }));
    expect((await publishActs(db)).newActs).toBe(0); // no document yet
    expect(await has(big, "tn-gig")).toBeUndefined();
    await saveActDoc(db, platform, id, null, doc("tn-gig-register"));
    expect(await publishAndNotify(db)).toMatchObject({ newActs: 2, companies: 2, told: 2 });
    for (const t of [big, basic]) {
      expect((await has(t, "tn-gig"))!.docs.map((x) => x.code)).toEqual(["tn-gig-register"]);
      expect(await last(t)).toMatchObject({ kind: "act", title: "New act added: Gig Workers" });
    }
    expect(await has(empty, "tn-gig")).toBeUndefined();
    const mails = await db.select().from(schema.emailOutbox).where(like(schema.emailOutbox.subject, "New act added%"));
    expect(mails).toHaveLength(2);
  });

  it("sends an all-India act to every company, and makes its document for every site", async () => {
    const id = await saveAct(db, platform, null, act({ code: "in-safety", name: "All India Safety Act", shortName: "Safety", stateName: ALL_INDIA }));
    await saveActDoc(db, platform, id, null, doc("in-safety-register"));
    expect((await publishActs(db)).newActs).toBe(3);
    for (const t of [big, basic, empty]) expect(await has(t, "in-safety")).toBeTruthy();
    const track = await monthTracker(db, big, 2026, 12, null);
    expect(track.rows.find((r) => r.doc.code === "in-safety-register")!.siteCount).toBe(6);
    const v = await setupView(db, big);
    expect(v.states[0]).toMatchObject({ state: ALL_INDIA });
    expect(v.states.filter((s) => s.state === "Central")).toHaveLength(1);
    // one all-India act does not make a new company follow a state
    expect((await listActs(db, empty)).map((x) => x.act.code)).toEqual(["in-safety"]);
  });

  it("sends an act of a state outside the full sets to sites there", async () => {
    const id = await saveAct(db, platform, null, act({ code: "mh-own", name: "Maharashtra Own Act", shortName: "MH own", stateName: "Maharashtra" }));
    await saveActDoc(db, platform, id, null, doc("mh-own-register"));
    expect((await publishActs(db)).newActs).toBe(1);
    expect(await has(big, "mh-own")).toBeTruthy();
    expect((await setupView(db, big)).states.find((s) => s.state === "Maharashtra")!.acts).toHaveLength(1);
  });

  it("switches an act off for everyone and back on, except where the company had switched it off itself", async () => {
    const c = await central("tn-lwf");
    await setActOn(db, basic, c.id, false, 1);
    const set = (active: boolean) => db.update(schema.acts).set({ active }).where(eq(schema.acts.id, c.id));
    await set(false);
    expect(await publishAndNotify(db)).toMatchObject({ actsOff: 1, told: 1 });
    expect(await has(big, "tn-lwf")).toBeUndefined();
    expect((await last(big)).body).toMatch(/Switched off: /);
    await expect(setActOn(db, big, c.id, true, 1)).rejects.toThrow(/switched this act off/);
    await ensureCompanyActs(db, big);
    expect(await has(big, "tn-lwf")).toBeUndefined();
    await set(true);
    expect(await publishAndNotify(db)).toMatchObject({ actsOn: 1, told: 1 });
    expect(await has(big, "tn-lwf")).toBeTruthy();
    expect((await last(big)).body).toMatch(/Switched on: /);
    expect(await has(basic, "tn-lwf")).toBeUndefined();
  });

  it("does the same for one document, also in a copy the company edited", async () => {
    const [c] = await db.select().from(schema.actDocuments).where(and(eq(schema.actDocuments.tenantId, platform), eq(schema.actDocuments.code, "tn-mw-muster")));
    const copy = async (t: number) => (await db.select().from(schema.actDocuments).where(and(eq(schema.actDocuments.tenantId, t), eq(schema.actDocuments.centralId, c.id))))[0];
    const mine = await copy(big);
    await saveActDoc(db, big, mine.actId, mine.id, doc("tn-mw-muster", { title: "Our muster" }));
    await setDocOn(db, basic, (await copy(basic)).id, false); // the company's own choice
    const set = (active: boolean) => db.update(schema.actDocuments).set({ active }).where(eq(schema.actDocuments.id, c.id));
    await set(false);
    expect((await publishActs(db)).docsRetired).toBe(1);
    expect((await copy(big)).active).toBe(false);
    await expect(setDocOn(db, big, mine.id, true)).rejects.toThrow(/switched this document off/);
    await set(true);
    expect((await publishActs(db)).docsOn).toBe(1);
    expect(await copy(big)).toMatchObject({ active: true, title: "Our muster" });
    expect((await copy(basic)).active).toBe(false);
  });

  it("sends edits and new documents, and can publish without telling anyone", async () => {
    const c = await central("tn-gig");
    await saveAct(db, platform, c.id, act({ code: "tn-gig", name: "Tamil Nadu Gig Workers Act, 2026", shortName: "Gig Workers" }));
    await saveActDoc(db, platform, c.id, null, doc("tn-gig-return"));
    const before = (await listNotifications(db, big)).length;
    expect(await publishAndNotify(db, false)).toMatchObject({ acts: 2, docsAdded: 2, told: 0 });
    expect((await listNotifications(db, big)).length).toBe(before);
    expect((await has(basic, "tn-gig"))!.act.name).toMatch(/2026/);
    expect((await has(basic, "tn-gig"))!.docs).toHaveLength(2);
  });

  it("leaves archived companies alone", async () => {
    const gone = await company("gone");
    await addStateActs(db, gone, "Tamil Nadu", 1);
    await db.update(schema.tenants).set({ archivedAt: new Date() }).where(eq(schema.tenants.id, gone));
    const id = await saveAct(db, platform, null, act({ code: "tn-late", shortName: "Late" }));
    await saveActDoc(db, platform, id, null, doc("tn-late-register"));
    expect((await publishAndNotify(db)).newActs).toBe(2);
    expect(await has(gone, "tn-late")).toBeUndefined();
    expect(await listNotifications(db, gone)).toHaveLength(0);
  });
});
