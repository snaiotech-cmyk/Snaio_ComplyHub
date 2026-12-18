/**
 * Employment form: HR sends the person a private link during onboarding; they fill in their own details and confirm.
 * The link is random (256 bits), works for 14 days and only until it is submitted; only its hash is stored.
 */
import { createHash, randomBytes } from "node:crypto";
import { and, eq } from "drizzle-orm";
import type { DB } from "../db";
import { candidates, tenants } from "../db/schema";
import { getResource } from "../resources";
import type { FieldDef } from "../resource-types";
import { JOINING_FIELDS } from "./joining";
import { getCandidate } from "./lifecycle";
import { UserError } from "./monthly";
import { parseValues } from "./records";

export const FORM_DAYS = 14;
const REQUIRED = new Set(["name", "fatherSpouseName", "gender", "dateOfBirth", "contactNo", "permanentAddress", "aadhaar", "pan", "bankName", "accountNumber", "ifsc", "maritalStatus", "nominee", "nomineeRelation"]);
const PERSONAL = ["salutation", "name", "fatherSpouseName", "gender", "dateOfBirth", "contactNo", "email", "permanentDistrict", "permanentAddress", "localAddress", "aadhaar", "pan", "uan", "esiNo", "isDisabled", "bankName", "accountNumber", "ifsc"];
/** Never sent back to the page once typed: the person types them again if the form is sent again. */
const PRIVATE = new Set(["aadhaar", "accountNumber"]);

export function employmentFields(): FieldDef[] {
  const emp = getResource("employees")!.fields;
  const sections: Record<string, string> = { salutation: "Personal details", permanentDistrict: "Address", aadhaar: "Identity, PF and ESI", bankName: "Bank account for salary" };
  const labels: Record<string, string> = { uan: "PF UAN (if you have one)", esiNo: "ESI number (if you have one)", isDisabled: "I am a person with a disability" };
  return [
    ...PERSONAL.map((n) => ({ ...emp.find((f) => f.name === n)!, section: sections[n] })),
    ...JOINING_FIELDS.filter((f) => f.name !== "noticeDays"),
  ].map((f) => ({ ...f, label: labels[f.name] ?? f.label, required: REQUIRED.has(f.name) }));
}
export const FORM_FIELD_NAMES = [...PERSONAL, ...JOINING_FIELDS.filter((f) => f.name !== "noticeDays").map((f) => f.name)];

const hash = (token: string) => createHash("sha256").update(token).digest("hex");

/** A new link for a person in onboarding; an earlier link stops working. */
export async function issueEmploymentForm(db: DB, tenantId: number, id: number, siteIds: number[] | null, now = new Date()) {
  const c = await getCandidate(db, tenantId, id, siteIds);
  if (c.stage !== "Onboarding") throw new UserError("The employment form is sent during onboarding.");
  const token = randomBytes(32).toString("base64url");
  await db.update(candidates).set({ formTokenHash: hash(token), formExpiresAt: new Date(now.getTime() + FORM_DAYS * 86400000), formSubmittedAt: null })
    .where(and(eq(candidates.tenantId, tenantId), eq(candidates.id, id)));
  return { token, email: c.data.email || c.email, name: c.data.name || c.name };
}

/** What the link opens: the form, a thank-you once submitted, or nothing. */
export async function openEmploymentForm(db: DB, token: string, now = new Date()) {
  if (!/^[\w-]{43}$/.test(token)) return null;
  const [r] = await db.select({ c: candidates, company: tenants.name }).from(candidates).innerJoin(tenants, eq(tenants.id, candidates.tenantId)).where(eq(candidates.formTokenHash, hash(token)));
  if (!r || r.c.stage !== "Onboarding" || !r.c.formExpiresAt || r.c.formExpiresAt < now) return null;
  if (r.c.formSubmittedAt) return { state: "done" as const, company: r.company, name: r.c.name };
  const values: Record<string, string> = {};
  for (const n of FORM_FIELD_NAMES) if (!PRIVATE.has(n) && r.c.data[n]) values[n] = r.c.data[n];
  return { state: "open" as const, company: r.company, name: r.c.name, position: r.c.position, values };
}

export async function submitEmploymentForm(db: DB, token: string, raw: Record<string, string>, now = new Date()) {
  const open = await openEmploymentForm(db, token, now);
  if (open?.state !== "open") throw new UserError("This link has expired or the form was already sent. Ask the company's HR for a new link.");
  const { values, errors } = parseValues({ ...getResource("employees")!, fields: employmentFields() }, raw, {});
  const digits = (k: string) => String(values[k] ?? "").replace(/[\s-]/g, "");
  if (values.aadhaar && !/^\d{12}$/.test(digits("aadhaar"))) errors.push("Aadhaar must have 12 digits.");
  if (values.pan && !/^[A-Z]{5}\d{4}[A-Z]$/i.test(digits("pan"))) errors.push("PAN looks like ABCDE1234F.");
  if (values.ifsc && !/^[A-Z]{4}0[A-Z0-9]{6}$/i.test(digits("ifsc"))) errors.push("IFSC looks like SBIN0001234.");
  if (values.contactNo && !/^(\+?91)?[6-9]\d{9}$/.test(digits("contactNo"))) errors.push("Enter a 10-digit mobile number.");
  if (raw.confirm !== "on") errors.push("Tick the box to confirm that your details are true.");
  if (errors.length) throw new UserError(errors.join("\n"));
  const mine: Record<string, string> = {};
  for (const n of FORM_FIELD_NAMES) {
    const v = values[n];
    mine[n] = v == null || v === false ? "" : v === true ? "on" : ["aadhaar", "pan", "ifsc"].includes(n) ? digits(n).toUpperCase() : String(v).slice(0, 1000);
  }
  await db.transaction(async (tx) => {
    const [c] = await tx.select().from(candidates).where(eq(candidates.formTokenHash, hash(token))).for("update");
    if (!c || c.formSubmittedAt || c.stage !== "Onboarding") throw new UserError("This form was already sent.");
    await tx.update(candidates).set({ data: { ...c.data, ...mine }, name: mine.name || c.name, formSubmittedAt: now, updatedAt: now }).where(eq(candidates.id, c.id));
  });
}
