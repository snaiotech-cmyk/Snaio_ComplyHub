/**
 * Documents collected from a candidate or an employee: upload, check, open and remove. A file for a joining-checklist
 * document also ticks it. A Site HR or Division Manager reaches only people at their own sites.
 */
import { and, asc, eq, inArray } from "drizzle-orm";
import type { DB } from "../db";
import { candidates, employeeFiles, employees, joinings, placements } from "../db/schema";
import { chatFileType } from "./chat";
import { JOINING_CHECKLIST } from "./joining";
import { UserError } from "./monthly";

export interface FileOwner { kind: "candidate" | "employee"; id: number }
export const FILE_KINDS: { key: string; label: string }[] = [
  ...JOINING_CHECKLIST.map(({ key, label }) => ({ key, label: label.replace(/ \(if any\)$/, "") })),
  { key: "nda", label: "Signed non-disclosure agreement (NDA)" },
  { key: "policies", label: "Signed policies acknowledgement" },
  { key: "other", label: "Other document" },
];
const ALLOWED = new Set(["application/pdf", "image/png", "image/jpeg"]);
const onChecklist = (key: string) => JOINING_CHECKLIST.some((x) => x.key === key);
const meta = {
  id: employeeFiles.id, docKey: employeeFiles.docKey, label: employeeFiles.label, name: employeeFiles.name, size: employeeFiles.size,
  candidateId: employeeFiles.candidateId, employeeId: employeeFiles.employeeId, verifiedAt: employeeFiles.verifiedAt, verifiedBy: employeeFiles.verifiedBy, createdAt: employeeFiles.createdAt,
};
export type EmployeeFile = { id: number; docKey: string; label: string; name: string; size: number; candidateId: number | null; employeeId: number | null; verifiedAt: Date | null; verifiedBy: string | null; createdAt: Date };

/** Whether this person is in the company and at one of the user's sites (null = every site). */
async function mayReach(db: DB, tenantId: number, o: FileOwner, siteIds: number[] | null) {
  if (o.kind === "candidate") {
    const [c] = await db.select({ siteId: candidates.siteId }).from(candidates).where(and(eq(candidates.tenantId, tenantId), eq(candidates.id, o.id)));
    return !!c && (!siteIds || (c.siteId != null && siteIds.includes(c.siteId)));
  }
  const [e] = await db.select({ id: employees.id }).from(employees).where(and(eq(employees.tenantId, tenantId), eq(employees.id, o.id)));
  if (!e) return false;
  if (!siteIds) return true;
  if (!siteIds.length) return false;
  const [p] = await db.select({ id: placements.id }).from(placements)
    .where(and(eq(placements.tenantId, tenantId), eq(placements.employeeId, o.id), inArray(placements.siteId, siteIds))).limit(1);
  return !!p;
}

const ownedBy = (tenantId: number, o: FileOwner) =>
  and(eq(employeeFiles.tenantId, tenantId), eq(o.kind === "candidate" ? employeeFiles.candidateId : employeeFiles.employeeId, o.id));

/** Ticks or unticks a checklist document of the candidate or of the employee's joining file. */
async function tick(db: DB, tenantId: number, o: FileOwner, key: string, on: boolean) {
  if (!onChecklist(key)) return;
  const t = o.kind === "candidate" ? candidates : joinings;
  const where = o.kind === "candidate" ? and(eq(candidates.tenantId, tenantId), eq(candidates.id, o.id)) : and(eq(joinings.tenantId, tenantId), eq(joinings.employeeId, o.id));
  const rows = await db.select({ id: t.id, checklist: t.checklist }).from(t).where(where);
  for (const r of rows) await db.update(t).set({ checklist: { ...r.checklist, [key]: on } }).where(eq(t.id, r.id));
}

export async function listFiles(db: DB, tenantId: number, o: FileOwner, siteIds: number[] | null): Promise<EmployeeFile[]> {
  if (!(await mayReach(db, tenantId, o, siteIds))) return [];
  return db.select(meta).from(employeeFiles).where(ownedBy(tenantId, o)).orderBy(asc(employeeFiles.docKey), asc(employeeFiles.id));
}

/** Checklist documents that have a file, so saving the form never unticks them. */
export async function uploadedKeys(db: DB, tenantId: number, o: FileOwner): Promise<string[]> {
  const rows = await db.selectDistinct({ k: employeeFiles.docKey }).from(employeeFiles).where(ownedBy(tenantId, o));
  return rows.map((r) => r.k).filter(onChecklist);
}

export async function addFile(db: DB, tenantId: number, o: FileOwner, f: { docKey: string; label?: string; name: string; bytes: Uint8Array }, by: number, siteIds: number[] | null) {
  if (!(await mayReach(db, tenantId, o, siteIds))) throw new UserError("This person is not at one of your sites.");
  const kind = FILE_KINDS.find((k) => k.key === f.docKey);
  if (!kind) throw new UserError("Choose which document this is.");
  if (!f.bytes.length) throw new UserError("Choose a file to upload.");
  const type = chatFileType(f.name, f.bytes);
  if ("error" in type && /larger|look like/.test(type.error)) throw new UserError(type.error);
  if ("error" in type || !ALLOWED.has(type.mime)) throw new UserError("Upload a PDF, JPG or PNG file.");
  const mime = type.mime;
  const label = f.docKey === "other" ? f.label?.trim().slice(0, 100) || kind.label : kind.label;
  return db.transaction(async (tx) => {
    const t = tx as unknown as DB;
    const [row] = await t.insert(employeeFiles).values({
      tenantId, candidateId: o.kind === "candidate" ? o.id : null, employeeId: o.kind === "employee" ? o.id : null, docKey: f.docKey, label,
      name: f.name.replace(/[^\w.\- ()]/g, "_").slice(-120), mime, size: f.bytes.length, data: Buffer.from(f.bytes).toString("base64"), uploadedBy: by,
    }).returning(meta);
    await tick(t, tenantId, o, f.docKey, true);
    return row;
  });
}

async function reachable(db: DB, tenantId: number, id: number, siteIds: number[] | null) {
  const [f] = await db.select().from(employeeFiles).where(and(eq(employeeFiles.tenantId, tenantId), eq(employeeFiles.id, id)));
  if (!f) return null;
  // once converted, the employee's sites decide
  const o: FileOwner | null = f.employeeId ? { kind: "employee", id: f.employeeId } : f.candidateId ? { kind: "candidate", id: f.candidateId } : null;
  return o && (await mayReach(db, tenantId, o, siteIds)) ? { f, o } : null;
}

/** The file with its content, or null when it is not this user's to open. */
export async function openFile(db: DB, tenantId: number, id: number, siteIds: number[] | null) {
  return (await reachable(db, tenantId, id, siteIds))?.f ?? null;
}

/** HR compared the file with the original (or takes the check back). */
export async function verifyFile(db: DB, tenantId: number, id: number, on: boolean, by: string, siteIds: number[] | null) {
  if (!(await reachable(db, tenantId, id, siteIds))) throw new UserError("Document not found.");
  await db.update(employeeFiles).set({ verifiedAt: on ? new Date() : null, verifiedBy: on ? by : null }).where(eq(employeeFiles.id, id));
}

/** Removes a file; the checklist tick goes when it was the last file of that document. */
export async function removeFile(db: DB, tenantId: number, id: number, siteIds: number[] | null) {
  const r = await reachable(db, tenantId, id, siteIds);
  if (!r) throw new UserError("Document not found.");
  await db.transaction(async (tx) => {
    const t = tx as unknown as DB;
    await t.delete(employeeFiles).where(eq(employeeFiles.id, id));
    if (!(await uploadedKeys(t, tenantId, r.o)).includes(r.f.docKey)) await tick(t, tenantId, r.o, r.f.docKey, false);
  });
  return r.f.label;
}
