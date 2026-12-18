/**
 * HR letters from the company's templates, and the documents uploaded for candidates and employees.
 * The text checks run always; the rest needs TEST_DATABASE_URL.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import type postgres from "postgres";
import * as schema from "@/lib/db/schema";
import type { DB } from "@/lib/db";
import { DEFAULT_TEMPLATES, unknownPlaceholders } from "@/lib/hr-templates";
import { addFile, listFiles, openFile, removeFile, verifyFile } from "@/lib/services/employee-files";
import { getJoining, updateChecklist } from "@/lib/services/joining";
import { buildLetter, letterBlocks, letterText, listTemplates } from "@/lib/services/letters";
import { convertToEmployee, createCandidate, releaseOffer, saveOnboarding, setOfferAnswer, toOnboarding } from "@/lib/services/lifecycle";
import { decemberCompany, freshDb, periodFor, testUrl } from "./helpers/db";

describe("letter text", () => {
  it("splits paragraphs and puts the pay table where the template has it", () => {
    expect(letterBlocks("Dear {{employee_name}},\r\n\r\nPay:\r\n{{pay_table}}\r\n\r\nThanks", { employee_name: "Meena {{pay_table}}" })).toEqual([
      { type: "text", text: "Dear Meena {{pay_table}}," }, { type: "text", text: "Pay:" }, { type: "pay" }, { type: "text", text: "Thanks" },
    ]);
  });
  it("finds misspelt placeholders; the ready-made texts have none", () => {
    expect(unknownPlaceholders("{{employee_name}} {{Employee Name}} {{salry}}")).toEqual(["Employee Name", "salry"]);
    for (const t of DEFAULT_TEMPLATES) expect(unknownPlaceholders(t.body), t.name).toEqual([]);
  });
});

const d = testUrl ? describe : describe.skip;
const pdf = new TextEncoder().encode("%PDF-1.4 test");

d("letters and uploaded documents on Postgres", () => {
  let client: postgres.Sql;
  let db: DB;
  let t: number;
  let tn: number;
  let ka: number;
  let cand: number;
  let emp: number;
  let joining: number;

  beforeAll(async () => {
    ({ client, db } = await freshDb());
    t = await decemberCompany(db);
    tn = (await periodFor(db, t, "FT-TN-01")).s.id;
    ka = (await periodFor(db, t, "FT-KA-01")).s.id;
    cand = (await createCandidate(db, t, { name: "Meena R", email: "meena@x.example", position: "Housekeeper", siteId: tn, expectedJoining: "2026-12-01", offer: { basic: 12000, da: 1500 } }, 1, null)).id;
  });
  afterAll(async () => { await client?.end(); });

  it("prints the offer from the company's own template, and emails the whole letter", async () => {
    await db.update(schema.hrTemplates).set({ body: "Hello {{employee_name}}, join as {{position}} for Rs {{monthly_pay}}.\n\n{{pay_table}}" })
      .where(and(eq(schema.hrTemplates.tenantId, t), eq(schema.hrTemplates.kind, "offer")));
    const l = await buildLetter(db, t, "offer", { kind: "candidate", id: cand }, null);
    expect(l.blocks).toEqual([{ type: "text", text: "Hello Meena R, join as Housekeeper for Rs 13,500." }, { type: "pay" }]);
    expect(letterText(l)).toContain("Gross pay per month: Rs 13,500");
    expect(await releaseOffer(db, t, cand, null, "Sunrise")).toBe(true);
    const [mail] = await db.select().from(schema.emailOutbox).where(eq(schema.emailOutbox.toAddress, "meena@x.example"));
    expect(mail.body).toContain("Hello Meena R, join as Housekeeper");
    expect(mail.body).not.toContain("/hr/");
  });

  it("fills the NDA and keeps missing details as a blank line; other sites and companies cannot print it", async () => {
    const nda = (await listTemplates(db, t)).find((x) => x.kind === "nda")!;
    const text = letterText(await buildLetter(db, t, nda.id, { kind: "candidate", id: cand }, [tn]));
    expect(text).toContain("Meena R, son / daughter / spouse of ____");
    await expect(buildLetter(db, t, nda.id, { kind: "candidate", id: cand }, [ka])).rejects.toThrow(/not found/);
    await expect(buildLetter(db, t + 999, nda.id, { kind: "candidate", id: cand }, null)).rejects.toThrow(/not found/);
  });

  it("uploads a document at onboarding, ticks it, and keeps the tick when the form is saved", async () => {
    await setOfferAnswer(db, t, cand, true, null);
    await toOnboarding(db, t, cand, null);
    const o = { kind: "candidate" as const, id: cand };
    await expect(addFile(db, t, o, { docKey: "aadhaar", name: "a.pdf", bytes: new TextEncoder().encode("not a pdf") }, 1, null)).rejects.toThrow(/does not look like/);
    await expect(addFile(db, t, o, { docKey: "aadhaar", name: "a.txt", bytes: pdf }, 1, null)).rejects.toThrow(/PDF, JPG or PNG/);
    await expect(addFile(db, t, o, { docKey: "nope", name: "a.pdf", bytes: pdf }, 1, null)).rejects.toThrow(/which document/);
    await expect(addFile(db, t, o, { docKey: "aadhaar", name: "a.pdf", bytes: pdf }, 1, [ka])).rejects.toThrow(/your sites/);
    await addFile(db, t, o, { docKey: "aadhaar", name: "a.pdf", bytes: pdf }, 1, [tn]);
    const [c] = await db.select().from(schema.candidates).where(eq(schema.candidates.id, cand));
    expect(c.checklist.aadhaar).toBe(true);
    await saveOnboarding(db, t, cand, { ...c.data, employeeCode: "NEW-001", aadhaar: "888800001111", pan: "ABCDE1234F", gender: "Female", dateOfBirth: "1995-01-01", skill: "Unskilled", wageType: "Monthly", zone: "All Zones", schedule: "Security Services" }, ["bank"], { policies: true, nda: true }, null);
    const r = await convertToEmployee(db, t, cand, null);
    emp = r.employeeId; joining = r.joiningId;
    expect((await getJoining(db, t, joining))!.j.checklist).toMatchObject({ aadhaar: true, bank: true });
  });

  it("carries the file to the employee, for their own site's HR only; verify and remove", async () => {
    const o = { kind: "employee" as const, id: emp };
    const [f] = await listFiles(db, t, o, [tn]);
    expect(f).toMatchObject({ docKey: "aadhaar", name: "a.pdf", verifiedAt: null });
    expect(Buffer.from((await openFile(db, t, f.id, [tn]))!.data, "base64").toString()).toBe("%PDF-1.4 test");
    expect(await openFile(db, t, f.id, [ka])).toBeNull();
    expect(await openFile(db, t, f.id, [])).toBeNull();
    expect(await openFile(db, t + 999, f.id, null)).toBeNull();
    expect(await listFiles(db, t, o, [ka])).toEqual([]);
    await expect(verifyFile(db, t, f.id, true, "HR", [ka])).rejects.toThrow(/not found/);
    await verifyFile(db, t, f.id, true, "HR", [tn]);
    expect((await listFiles(db, t, o, null))[0].verifiedBy).toBe("HR");
    expect(await updateChecklist(db, t, joining, [])).toMatchObject({ aadhaar: true, bank: false });
    await expect(removeFile(db, t, f.id, [ka])).rejects.toThrow(/not found/);
    await removeFile(db, t, f.id, [tn]);
    expect(await listFiles(db, t, o, null)).toEqual([]);
    expect((await getJoining(db, t, joining))!.j.checklist.aadhaar).toBe(false);
  });

  it("prints the appointment letter for the employee with the placement's pay", async () => {
    const a = (await listTemplates(db, t)).find((x) => x.kind === "appointment")!;
    const l = await buildLetter(db, t, a.id, { kind: "employee", id: emp }, [tn]);
    expect(letterText(l)).toContain("Your Employee ID is NEW-001");
    expect(l.total).toBe(13500);
  });
});
