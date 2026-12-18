/**
 * Letters printed from the company's templates (HR Management > Letter templates) for a candidate or an employee.
 * Details that are not filled in yet print as a blank line, to be written by hand.
 */
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import type { DB } from "../db";
import { candidates, departments, exits, hrTemplates, placements, sites } from "../db/schema";
import { dmy, inr, rupeesInWords } from "../format";
import { DEFAULT_TEMPLATES, fillTemplate, PLACEHOLDERS } from "../hr-templates";
import { employeeRecord } from "./employee-record";
import { getCandidate, OFFER_PARTS } from "./lifecycle";
import { UserError } from "./monthly";
import { lettersAllowed, serviceLength } from "../leave-exit";
import { loadLetterhead } from "./snapshot";

export interface LetterFor { kind: "candidate" | "employee"; id: number }
export interface PayLine { label: string; amount: number }
interface Subject {
  name: string; code?: string | null; father?: string | null; position?: string | null; departmentId?: number | null; siteId?: number | null;
  joining?: string | null; mobile?: string | null; email?: string | null; pay: PayLine[]; date?: string; exitDate?: string; service?: string;
}
const BLANK = "________________";
const total = (pay: PayLine[]) => pay.reduce((s, p) => s + p.amount, 0);

async function subjectOf(db: DB, tenantId: number, who: LetterFor, siteIds: number[] | null): Promise<Subject> {
  if (who.kind === "candidate") {
    const c = await getCandidate(db, tenantId, who.id, siteIds);
    // onboarding details win over what recruitment recorded
    const d = c.stage === "Onboarding" || c.stage === "Converted" ? c.data : {};
    const daily = d.wageType === "Daily" ? Number(d.dailyRate) || 0 : 0;
    const pay = daily ? [{ label: "Daily wage (26 days)", amount: daily * 26 }]
      : OFFER_PARTS.map((p) => ({ label: p.label, amount: Number(d[p.key] ?? c.offer[p.key]) || 0 })).filter((p) => p.amount);
    return {
      name: d.name || c.name, code: d.employeeCode, father: d.fatherSpouseName, position: d.designation || c.position, departmentId: c.departmentId, siteId: Number(d.siteId) || c.siteId,
      joining: d.dateOfJoining || c.expectedJoining, mobile: d.contactNo || c.contactNo, email: d.email || c.email, pay,
    };
  }
  const r = await employeeRecord(db, tenantId, who.id, siteIds);
  // a scoped user sees the placement at their own site
  const p = (siteIds ? r.placements.find((x) => siteIds.includes(x.p.siteId) && x.p.status === "Active") ?? r.placements.find((x) => siteIds.includes(x.p.siteId)) : r.current)?.p;
  return {
    name: r.e.name, code: r.e.employeeCode, father: r.e.fatherSpouseName, position: p?.designation, departmentId: r.e.departmentId, siteId: p?.siteId, joining: p?.dateOfJoining,
    mobile: r.e.contactNo, email: r.e.email,
    pay: !p ? [] : p.wageType === "Daily" ? [{ label: "Daily wage (26 days)", amount: p.dailyRate * 26 }] : OFFER_PARTS.map((x) => ({ label: x.label, amount: p[x.key] })).filter((x) => x.amount),
  };
}

/** The employee's latest completed exit (at this user's sites). */
export async function lastExit(db: DB, tenantId: number, employeeId: number, siteIds: number[] | null) {
  const [x] = await db.select({ x: exits, p: placements }).from(exits).innerJoin(placements, eq(placements.id, exits.placementId))
    .where(and(eq(exits.tenantId, tenantId), eq(placements.employeeId, employeeId), inArray(exits.status, ["Exited", "Paid"]), siteIds ? inArray(placements.siteId, siteIds.length ? siteIds : [-1]) : undefined)).orderBy(desc(exits.exitDate), desc(exits.id)).limit(1);
  return x ?? null;
}

/** The templates in use, for the "Letters" list. */
export async function listTemplates(db: DB, tenantId: number) {
  return db.select({ id: hrTemplates.id, kind: hrTemplates.kind, name: hrTemplates.name }).from(hrTemplates)
    .where(and(eq(hrTemplates.tenantId, tenantId), eq(hrTemplates.active, true))).orderBy(asc(hrTemplates.id));
}

/** The company's offer template in use (the first one), else the ready-made text. */
export async function offerTemplate(db: DB, tenantId: number): Promise<{ title: string; body: string }> {
  const [t] = await db.select().from(hrTemplates).where(and(eq(hrTemplates.tenantId, tenantId), eq(hrTemplates.kind, "offer"), eq(hrTemplates.active, true))).orderBy(asc(hrTemplates.id)).limit(1);
  return t ?? DEFAULT_TEMPLATES.find((x) => x.kind === "offer")!;
}

async function valuesFor(db: DB, tenantId: number, s: Subject, lh: Awaited<ReturnType<typeof loadLetterhead>>, today: string) {
  const [site] = s.siteId ? await db.select().from(sites).where(and(eq(sites.tenantId, tenantId), eq(sites.id, s.siteId))) : [];
  const [dept] = s.departmentId ? await db.select().from(departments).where(and(eq(departments.tenantId, tenantId), eq(departments.id, s.departmentId))) : [];
  const gross = total(s.pay);
  const v: Record<string, string> = {
    employee_name: s.name, employee_id: s.code ?? "", father_name: s.father ?? "", position: s.position ?? "", department: dept?.name ?? "",
    site: site ? `${site.siteName}, ${site.location ?? site.stateName}` : "", joining_date: dmy(s.joining), monthly_pay: gross ? inr(gross, 0) : "", annual_pay: gross ? inr(gross * 12, 0) : "",
    pay_in_words: gross ? rupeesInWords(gross) : "", company_name: lh.name, company_address: lh.address, signatory: lh.signatory, today: dmy(today), exit_date: dmy(s.exitDate), service_period: s.service ?? "", mobile: s.mobile ?? "", email: s.email ?? "",
  };
  for (const p of PLACEHOLDERS) if (p.key !== "pay_table" && !v[p.key]?.trim()) v[p.key] = BLANK;
  return v;
}

export type LetterBlock = { type: "text"; text: string } | { type: "pay" };
/** Paragraphs of a filled letter; {{pay_table}} becomes its own block wherever it stands. */
export function letterBlocks(body: string, values: Record<string, string>): LetterBlock[] {
  return body.replace(/\r\n/g, "\n").split(/(\{\{\s*pay_table\s*\}\})/).flatMap((part): LetterBlock[] =>
    /^\{\{\s*pay_table\s*\}\}$/.test(part) ? [{ type: "pay" }] : fillTemplate(part, values).split(/\n\s*\n/).map((t) => t.trim()).filter(Boolean).map((text) => ({ type: "text", text })));
}

/** One letter, ready to print. template: a template id, or "offer" for the offer letter. */
export async function buildLetter(db: DB, tenantId: number, template: number | "offer", who: LetterFor, siteIds: number[] | null) {
  let t: { title: string; body: string };
  let kind = "offer";
  if (template === "offer") t = await offerTemplate(db, tenantId);
  else {
    const [row] = await db.select().from(hrTemplates).where(and(eq(hrTemplates.tenantId, tenantId), eq(hrTemplates.id, template)));
    if (!row) throw new UserError("Letter template not found.");
    t = { title: row.title || row.name, body: row.body };
    kind = row.kind;
  }
  const s = await subjectOf(db, tenantId, who, siteIds);
  if (kind === "experience") {
    // only after the exit is completed, and never for a worker who absconded
    const x = who.kind === "employee" ? await lastExit(db, tenantId, who.id, siteIds) : null;
    if (!x) throw new UserError("The experience letter is available after the exit is completed.");
    if (!lettersAllowed(x.x)) throw new UserError(`No experience letter is given for an exit marked ${x.x.exitReason}.`);
    Object.assign(s, { position: x.p.designation, siteId: x.p.siteId, joining: x.p.dateOfJoining, exitDate: x.x.exitDate, service: serviceLength(x.p.dateOfJoining, x.x.exitDate) });
  }
  const lh = await loadLetterhead(db, tenantId);
  let date = new Date().toISOString().slice(0, 10);
  if (template === "offer" && who.kind === "candidate") {
    const [c] = await db.select({ at: candidates.offerReleasedAt }).from(candidates).where(and(eq(candidates.tenantId, tenantId), eq(candidates.id, who.id)));
    if (c?.at) date = c.at.toISOString().slice(0, 10);
  }
  const values = await valuesFor(db, tenantId, s, lh, date);
  return { kind, title: t.title, date, name: s.name, mobile: s.mobile ?? "", email: s.email ?? "", blocks: letterBlocks(t.body, values), pay: s.pay, total: total(s.pay), letterhead: lh };
}
export type Letter = Awaited<ReturnType<typeof buildLetter>>;

/** The same letter as plain text, for the email. */
export function letterText(l: Letter): string {
  const pay = [...l.pay.map((p) => `  ${p.label}: Rs ${inr(p.amount, 0)}`), `  Gross pay per month: Rs ${inr(l.total, 0)}`].join("\n");
  return l.blocks.map((b) => (b.type === "pay" ? pay : b.text)).join("\n\n");
}
