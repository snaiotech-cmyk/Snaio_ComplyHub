/**
 * Employee lifecycle: Recruitment -> Onboarding -> Employee, with a Convert step between each.
 *  - Recruitment: the candidate, the position and the offered monthly pay; the offer letter is released (emailed when
 *    the candidate has an email) and marked accepted or declined.
 *  - Onboarding: every joining-form detail, department and site, the document checklist, policies and NDA accepted.
 *  - Convert to employee: the joining workflow makes the employee and the placement (minimum wage and age checked),
 *    and the department is set. The candidate keeps the link, so the employee record shows where they came from.
 */
import { and, desc, eq, inArray } from "drizzle-orm";
import type { DB } from "../db";
import { candidates, employees, joinings, sites } from "../db/schema";
import { PRODUCT } from "../format";
import { createJoining } from "./joining";
import { sendMail } from "./mail";
import { UserError } from "./monthly";

export const STAGES = ["Recruitment", "Onboarding", "Converted", "Dropped"] as const;
export const OFFER_PARTS = [
  { key: "basic", label: "Basic" }, { key: "da", label: "Dearness allowance (DA)" }, { key: "hra", label: "House rent allowance (HRA)" },
  { key: "conveyance", label: "Conveyance" }, { key: "special", label: "Special allowance" },
] as const;

export const offerTotal = (o: Record<string, number>) => OFFER_PARTS.reduce((s, p) => s + (Number(o[p.key]) || 0), 0);
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface RecruitInput { name: string; email?: string; contactNo?: string; source?: string; position?: string; departmentId?: number | null; siteId?: number | null; expectedJoining?: string | null; offer: Record<string, number>; notes?: string }

async function inSites(db: DB, tenantId: number, siteId: number | null | undefined, siteIds: number[] | null) {
  if (siteId == null) { if (siteIds) throw new UserError("Pick the site."); return; }
  const [s] = await db.select({ id: sites.id }).from(sites).where(and(eq(sites.tenantId, tenantId), eq(sites.id, siteId)));
  if (!s || (siteIds && !siteIds.includes(siteId))) throw new UserError("That site is not one of your sites.");
}

function clean(i: RecruitInput) {
  const name = i.name.trim();
  if (name.length < 2) throw new UserError("Enter the candidate's name.");
  const email = (i.email ?? "").trim().toLowerCase();
  if (email && !EMAIL.test(email)) throw new UserError("The email is not valid.");
  const offer: Record<string, number> = {};
  for (const p of OFFER_PARTS) { const v = Number(i.offer[p.key]) || 0; if (v < 0) throw new UserError(`${p.label} cannot be negative.`); if (v) offer[p.key] = v; }
  return { name, email: email || null, contactNo: i.contactNo?.trim() || null, source: i.source?.trim() || null, position: i.position?.trim() || null,
    departmentId: i.departmentId || null, siteId: i.siteId || null, expectedJoining: i.expectedJoining || null, offer, notes: i.notes?.trim() || null };
}

export async function listCandidates(db: DB, tenantId: number, siteIds: number[] | null) {
  return db.select({ c: candidates, site: sites.siteName, siteCode: sites.siteCode, empCode: employees.employeeCode }).from(candidates)
    .leftJoin(sites, eq(sites.id, candidates.siteId)).leftJoin(employees, eq(employees.id, candidates.employeeId))
    .where(and(eq(candidates.tenantId, tenantId), siteIds ? inArray(candidates.siteId, siteIds.length ? siteIds : [-1]) : undefined))
    .orderBy(desc(candidates.updatedAt)).limit(500);
}

export async function getCandidate(db: DB, tenantId: number, id: number, siteIds: number[] | null) {
  const [c] = await db.select().from(candidates).where(and(eq(candidates.tenantId, tenantId), eq(candidates.id, id)));
  if (!c || (siteIds && (c.siteId == null || !siteIds.includes(c.siteId)))) throw new UserError("Candidate not found.");
  return c;
}

export async function createCandidate(db: DB, tenantId: number, i: RecruitInput, by: number, siteIds: number[] | null) {
  const v = clean(i);
  await inSites(db, tenantId, v.siteId, siteIds);
  const [c] = await db.insert(candidates).values({ tenantId, ...v, createdBy: by }).returning();
  return c;
}

export async function updateRecruitment(db: DB, tenantId: number, id: number, i: RecruitInput, siteIds: number[] | null) {
  const c = await getCandidate(db, tenantId, id, siteIds);
  if (c.stage !== "Recruitment") throw new UserError("The candidate has moved on from recruitment.");
  const v = clean(i);
  await inSites(db, tenantId, v.siteId, siteIds);
  const offerChanged = JSON.stringify(v.offer) !== JSON.stringify(c.offer);
  // a changed offer must be released again
  await db.update(candidates).set({ ...v, ...(offerChanged && c.offerStatus !== "Draft" ? { offerStatus: "Draft", offerReleasedAt: null, offerAcceptedAt: null } : {}), updatedAt: new Date() })
    .where(eq(candidates.id, id));
}

/** Releases the offer letter: marks it released and emails it when the candidate has an email. */
export async function releaseOffer(db: DB, tenantId: number, id: number, siteIds: number[] | null, company: string, link: string) {
  const c = await getCandidate(db, tenantId, id, siteIds);
  if (c.stage !== "Recruitment") throw new UserError("The candidate has moved on from recruitment.");
  if (!c.position) throw new UserError("Enter the position before releasing the offer.");
  if (!offerTotal(c.offer)) throw new UserError("Enter the offered monthly pay before releasing the offer.");
  await db.update(candidates).set({ offerStatus: "Released", offerReleasedAt: new Date(), updatedAt: new Date() }).where(eq(candidates.id, id));
  if (c.email) {
    const lines = OFFER_PARTS.filter((p) => c.offer[p.key]).map((p) => `  ${p.label}: Rs ${c.offer[p.key].toLocaleString("en-IN")}`).join("\n");
    await sendMail(db, { tenantId, to: c.email, subject: `Offer of employment: ${c.position} at ${company}`,
      text: `Dear ${c.name},\n\nWe are pleased to offer you the position of ${c.position} at ${company}.\n\nMonthly pay:\n${lines}\n  Total: Rs ${offerTotal(c.offer).toLocaleString("en-IN")} per month\n\n${c.expectedJoining ? `Expected date of joining: ${c.expectedJoining}\n\n` : ""}Please reply to confirm that you accept. Your offer letter: ${link}\n\n${company}\n(sent with ${PRODUCT})\n` });
  }
  return !!c.email;
}

export async function setOfferAnswer(db: DB, tenantId: number, id: number, accepted: boolean, siteIds: number[] | null) {
  const c = await getCandidate(db, tenantId, id, siteIds);
  if (c.offerStatus !== "Released" && c.offerStatus !== "Accepted" && c.offerStatus !== "Declined") throw new UserError("Release the offer letter first.");
  await db.update(candidates).set({ offerStatus: accepted ? "Accepted" : "Declined", offerAcceptedAt: accepted ? new Date() : null, updatedAt: new Date() }).where(eq(candidates.id, id));
}

/** Convert: Recruitment -> Onboarding (the offer must be accepted). The recruitment details fill the onboarding form. */
export async function toOnboarding(db: DB, tenantId: number, id: number, siteIds: number[] | null) {
  const c = await getCandidate(db, tenantId, id, siteIds);
  if (c.stage !== "Recruitment") throw new UserError("The candidate is not in recruitment.");
  if (c.offerStatus !== "Accepted") throw new UserError("The candidate must accept the offer before onboarding.");
  const data: Record<string, string> = { ...c.data, name: c.name, designation: c.position ?? "", ...(c.email ? { email: c.email } : {}), ...(c.contactNo ? { contactNo: c.contactNo } : {}),
    ...(c.siteId ? { siteId: String(c.siteId) } : {}), ...(c.departmentId ? { departmentId: String(c.departmentId) } : {}), ...(c.expectedJoining ? { dateOfJoining: c.expectedJoining } : {}) };
  for (const p of OFFER_PARTS) if (c.offer[p.key]) data[p.key] = String(c.offer[p.key]);
  await db.update(candidates).set({ stage: "Onboarding", data, updatedAt: new Date() }).where(eq(candidates.id, id));
}

export async function saveOnboarding(db: DB, tenantId: number, id: number, raw: Record<string, string>, checklist: string[], accept: { policies: boolean; nda: boolean }, siteIds: number[] | null) {
  const c = await getCandidate(db, tenantId, id, siteIds);
  if (c.stage !== "Onboarding") throw new UserError("The candidate is not in onboarding.");
  const siteId = Number(raw.siteId) || null;
  if (siteId) await inSites(db, tenantId, siteId, siteIds);
  const data: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw)) if (typeof v === "string" && !k.startsWith("$") && !k.startsWith("chk_") && v.length < 2000) data[k] = v;
  await db.update(candidates).set({
    data, siteId: siteId ?? c.siteId, departmentId: Number(raw.departmentId) || c.departmentId, name: raw.name?.trim() || c.name,
    checklist: Object.fromEntries(checklist.map((k) => [k, true])),
    policiesAcceptedAt: accept.policies ? c.policiesAcceptedAt ?? new Date() : null, ndaAcceptedAt: accept.nda ? c.ndaAcceptedAt ?? new Date() : null, updatedAt: new Date(),
  }).where(eq(candidates.id, id));
}

/** Convert: Onboarding -> Employee. Makes the employee and the placement through the joining workflow. */
export async function convertToEmployee(db: DB, tenantId: number, id: number, siteIds: number[] | null) {
  const c = await getCandidate(db, tenantId, id, siteIds);
  if (c.stage !== "Onboarding") throw new UserError("Only a candidate in onboarding can be converted to an employee.");
  if (!c.policiesAcceptedAt || !c.ndaAcceptedAt) throw new UserError("The candidate must accept the company policies and the NDA first.");
  const { employee, joining } = await createJoining(db, tenantId, c.data, siteIds);
  await db.update(joinings).set({ checklist: c.checklist ?? {} }).where(eq(joinings.id, joining.id));
  if (c.departmentId) await db.update(employees).set({ departmentId: c.departmentId }).where(eq(employees.id, employee.id as number));
  await db.update(candidates).set({ stage: "Converted", employeeId: employee.id as number, updatedAt: new Date() }).where(eq(candidates.id, id));
  return { employeeId: employee.id as number, joiningId: joining.id };
}

export async function dropCandidate(db: DB, tenantId: number, id: number, siteIds: number[] | null) {
  const c = await getCandidate(db, tenantId, id, siteIds);
  if (c.stage === "Converted") throw new UserError("The candidate is already an employee.");
  await db.update(candidates).set({ stage: "Dropped", updatedAt: new Date() }).where(eq(candidates.id, id));
}

/** Where an employee came from (for the employee record). */
export async function candidateOf(db: DB, tenantId: number, employeeId: number) {
  const [c] = await db.select().from(candidates).where(and(eq(candidates.tenantId, tenantId), eq(candidates.employeeId, employeeId)));
  return c ?? null;
}
