/** PF and ESI papers of a wage month, as downloaded from the EPFO and ESIC portals after filing. */
import { and, asc, eq } from "drizzle-orm";
import type { DB } from "../db";
import { filingFiles } from "../db/schema";
import { FILING_KINDS } from "../filings";
import { chatFileType } from "./chat";
import { UserError } from "./monthly";
import { parseDate } from "./records";

const meta = {
  id: filingFiles.id, kind: filingFiles.kind, name: filingFiles.name, size: filingFiles.size, amount: filingFiles.amount, refNo: filingFiles.refNo, paidOn: filingFiles.paidOn,
  uploadedBy: filingFiles.uploadedBy, createdAt: filingFiles.createdAt,
};

export const listFilings = (db: DB, tenantId: number, year: number, month: number) => db.select(meta).from(filingFiles)
  .where(and(eq(filingFiles.tenantId, tenantId), eq(filingFiles.year, year), eq(filingFiles.month, month))).orderBy(asc(filingFiles.id));

export async function addFiling(db: DB, tenantId: number, i: { year: number; month: number; kind: string; name: string; bytes: Uint8Array; amount?: string; refNo?: string; paidOn?: string }, by: string) {
  if (!FILING_KINDS.some((k) => k.key === i.kind)) throw new UserError("Choose which paper this is.");
  if (!(i.month >= 1 && i.month <= 12 && i.year >= 2000 && i.year <= 2100)) throw new UserError("Choose the wage month.");
  if (!i.bytes.length) throw new UserError("Choose a file to upload.");
  const type = chatFileType(i.name, i.bytes);
  if ("error" in type) throw new UserError(type.error.replace("Attach", "Upload"));
  const amount = Number((i.amount ?? "").replace(/,/g, "") || 0);
  if (!(amount >= 0 && amount < 1e12)) throw new UserError("The amount must be a number.");
  const paidOn = i.paidOn ? parseDate(i.paidOn) : null;
  if (paidOn === "invalid") throw new UserError("Check the date.");
  const [r] = await db.insert(filingFiles).values({
    tenantId, year: i.year, month: i.month, kind: i.kind, name: i.name.replace(/[^\w.\- ()]/g, "_").slice(-120), mime: type.mime, size: i.bytes.length, data: Buffer.from(i.bytes).toString("base64"),
    amount, refNo: i.refNo?.trim().slice(0, 100) || null, paidOn, uploadedBy: by,
  }).returning(meta);
  return r;
}

export async function openFiling(db: DB, tenantId: number, id: number) {
  const [f] = await db.select().from(filingFiles).where(and(eq(filingFiles.tenantId, tenantId), eq(filingFiles.id, id)));
  return f ?? null;
}

export async function removeFiling(db: DB, tenantId: number, id: number) {
  const r = await db.delete(filingFiles).where(and(eq(filingFiles.tenantId, tenantId), eq(filingFiles.id, id))).returning({ name: filingFiles.name });
  if (!r.length) throw new UserError("File not found.");
  return r[0].name;
}
