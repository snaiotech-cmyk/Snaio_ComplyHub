/**
 * Joining workflow: one form creates the employee and the placement (minimum wage checked), keeps the
 * nominee and previous-PF details, and tracks the joining documents until the file is complete.
 */
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import type { DB } from "../db";
import { employees, joinings, placements, sites } from "../db/schema";
import type { FieldDef } from "../resources";
import { getResource } from "../resources";
import { UserError } from "./monthly";
import { parseValues, refsForSubmit, saveRecord } from "./records";

export const JOINING_CHECKLIST: { key: string; label: string; required: boolean }[] = [
  { key: "aadhaar", label: "Aadhaar copy", required: true },
  { key: "pan", label: "PAN copy", required: true },
  { key: "govid", label: "Government photo ID with address (voter ID, driving licence or passport)", required: true },
  { key: "bank", label: "Bank passbook or cancelled cheque", required: true },
  { key: "photo", label: "Photographs", required: true },
  { key: "age", label: "Age proof (18 or above)", required: true },
  { key: "education", label: "Education certificates (for freshers)", required: false },
  { key: "experience", label: "Experience or relieving letter (if worked before)", required: false },
  { key: "epf11", label: "EPF Form 11 signed", required: true },
  { key: "nomination", label: "EPF Form 2 nomination", required: true },
  { key: "esi", label: "ESI declaration / e-Pehchan card", required: false },
  { key: "appointment", label: "Appointment letter signed and returned", required: true },
  { key: "card", label: "Employment card (Form XIV) issued", required: true },
];

/** Extra fields kept on the joining (printed on EPF Form 11 and the appointment letter). */
export const JOINING_FIELDS: FieldDef[] = [
  { name: "maritalStatus", label: "Marital status", type: "select", options: ["Single", "Married", "Widowed", "Divorced"], section: "Nominee and previous PF" },
  { name: "nominee", label: "Nominee name", type: "text" },
  { name: "nomineeRelation", label: "Nominee relation", type: "text" },
  { name: "previousPf", label: "Previous UAN / PF number (if any)", type: "text" },
  { name: "previousExit", label: "Exit date from previous employer", type: "date" },
  { name: "noticeDays", label: "Notice period (days)", type: "number", default: 30 },
];

const EMP_SKIP = new Set(["status", "declared80C", "otherDeclarations"]);
const PL_SKIP = new Set(["employeeId", "dateOfExit", "minWage", "minWageCheck", "status"]);

/** The employee fields of a new joiner: Aadhaar and PAN are mandatory (the master and CSV import still accept older records without). */
const joinerFields = () => getResource("employees")!.fields.filter((f) => !EMP_SKIP.has(f.name)).map((f) => (f.name === "pan" || f.name === "aadhaar" ? { ...f, required: true } : f));

/** All fields of the joining form: worker, placement and nominee. */
export function joiningFields(): FieldDef[] {
  const emp = joinerFields();
  const pl = getResource("placements")!.fields.filter((f) => !PL_SKIP.has(f.name));
  // the joining form picks from the masters; new names are added on the masters themselves
  return [...emp, ...pl.map((f) => (f.addable ? { ...f, addable: false } : f)).map((f, i) => (i === 0 ? { ...f, section: "Placement" } : f)), ...JOINING_FIELDS];
}

/** Next Employee ID: the most used prefix with the highest number + 1 (FT-E024 -> FT-E025). */
export async function nextEmployeeCode(db: DB, tenantId: number) {
  const codes = (await db.select({ c: employees.employeeCode }).from(employees).where(eq(employees.tenantId, tenantId)).orderBy(desc(employees.id)).limit(5000)).map((x) => x.c);
  const parts = codes.map((c) => /^(.*?)(\d+)$/.exec(c)).filter((m): m is RegExpExecArray => !!m);
  if (!parts.length) return "E0001";
  const count = new Map<string, number>();
  for (const m of parts) count.set(m[1], (count.get(m[1]) ?? 0) + 1);
  const prefix = [...count.entries()].sort((a, b) => b[1] - a[1])[0][0];
  const same = parts.filter((m) => m[1] === prefix);
  const width = Math.max(...same.map((m) => m[2].length));
  const next = Math.max(...same.map((m) => Number(m[2]))) + 1;
  return `${prefix}${String(next).padStart(width, "0")}`;
}

export async function createJoining(db: DB, tenantId: number, raw: Record<string, string>, siteIds?: number[] | null) {
  const empRes = getResource("employees")!;
  const plRes = getResource("placements")!;
  const empFields = joinerFields();
  const plFields = plRes.fields.filter((f) => !PL_SKIP.has(f.name));
  const e = parseValues({ ...empRes, fields: empFields }, raw, await refsForSubmit(db, tenantId, { ...empRes, fields: empFields }, raw, siteIds));
  const p = parseValues({ ...plRes, fields: plFields }, raw, await refsForSubmit(db, tenantId, plRes, raw, siteIds));
  const errors = [...e.errors, ...p.errors];
  const doj = p.values.dateOfJoining as string | null;
  const dob = e.values.dateOfBirth as string | null;
  if (dob && doj) {
    const age = (Date.parse(doj) - Date.parse(dob)) / 31557600000;
    if (age < 18) errors.push("The worker is under 18 on the date of joining.");
  }
  if (p.values.wageType !== "Daily" && !Number(p.values.basic) && !p.values.salaryTemplateId) errors.push("Enter Basic per month or pick a salary template.");
  if (p.values.wageType === "Daily" && !Number(p.values.dailyRate)) errors.push("Enter the daily wage rate.");
  if (errors.length) throw new UserError(errors.join("\n"));
  const details: Record<string, string> = {};
  for (const f of JOINING_FIELDS) if (raw[f.name]) details[f.name] = String(raw[f.name]).slice(0, 200);
  return db.transaction(async (tx) => {
    const t = tx as unknown as DB;
    const emp = await saveRecord(t, tenantId, empRes, null, { ...e.values, status: "Active" });
    const pl = await saveRecord(t, tenantId, plRes, null, { ...p.values, employeeId: emp.id, status: "Active" }, { siteIds });
    const [j] = await t.insert(joinings).values({ tenantId, employeeId: emp.id as number, placementId: pl.id as number, details, checklist: {} }).returning();
    return { joining: j, employee: emp, placement: pl };
  });
}

export async function getJoining(db: DB, tenantId: number, id: number, siteIds?: number[] | null) {
  const [row] = await db.select({ j: joinings, e: employees, p: placements, s: sites }).from(joinings)
    .leftJoin(employees, eq(employees.id, joinings.employeeId)).leftJoin(placements, eq(placements.id, joinings.placementId)).leftJoin(sites, eq(sites.id, placements.siteId))
    .where(and(eq(joinings.tenantId, tenantId), eq(joinings.id, id), siteIds ? inArray(placements.siteId, siteIds.length ? siteIds : [-1]) : undefined));
  return row ?? null;
}

export async function listJoinings(db: DB, tenantId: number, siteIds?: number[] | null) {
  return db.select({ j: joinings, code: employees.employeeCode, name: employees.name, site: sites.siteCode, doj: placements.dateOfJoining, designation: placements.designation })
    .from(joinings).leftJoin(employees, eq(employees.id, joinings.employeeId)).leftJoin(placements, eq(placements.id, joinings.placementId)).leftJoin(sites, eq(sites.id, placements.siteId))
    .where(and(eq(joinings.tenantId, tenantId), siteIds ? inArray(placements.siteId, siteIds.length ? siteIds : [-1]) : undefined)).orderBy(sql`case when ${joinings.status} = 'Completed' then 1 else 0 end`, desc(joinings.id)).limit(200);
}

export const checklistLeft = (c: Record<string, boolean>) => JOINING_CHECKLIST.filter((x) => x.required && !c[x.key]);

export async function updateChecklist(db: DB, tenantId: number, id: number, checked: string[], siteIds?: number[] | null) {
  const row = await getJoining(db, tenantId, id, siteIds);
  if (!row) throw new UserError("Joining not found.");
  // a document with an uploaded file stays ticked
  const { uploadedKeys } = await import("./employee-files");
  const files = row.j.employeeId ? await uploadedKeys(db, tenantId, { kind: "employee", id: row.j.employeeId }) : [];
  const c = Object.fromEntries(JOINING_CHECKLIST.map((x) => [x.key, checked.includes(x.key) || files.includes(x.key)]));
  await db.update(joinings).set({ checklist: c }).where(and(eq(joinings.tenantId, tenantId), eq(joinings.id, id)));
  return c;
}

export async function completeJoining(db: DB, tenantId: number, id: number, siteIds?: number[] | null) {
  const row = await getJoining(db, tenantId, id, siteIds);
  if (!row) throw new UserError("Joining not found.");
  const left = checklistLeft(row.j.checklist ?? {});
  if (left.length) throw new UserError(`Still missing: ${left.map((x) => x.label).join(", ")}.`);
  await db.update(joinings).set({ status: "Completed", completedAt: new Date() }).where(and(eq(joinings.tenantId, tenantId), eq(joinings.id, id)));
}
