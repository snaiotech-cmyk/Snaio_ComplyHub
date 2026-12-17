/**
 * Chat between a company's Super Admin and the Developer Admin team: one conversation per company, with
 * attachments (PDF, images, Excel, Word, CSV, text; up to 5 MB, checked by content, kept in the database).
 */
import { and, asc, desc, eq, isNull, ne, sql } from "drizzle-orm";
import type { DB } from "../db";
import { chatFiles, chatMessages, tenants } from "../db/schema";
import { UserError } from "./monthly";
import { notifyCompany, notifyDevelopers } from "./notify";

export const CHAT_FILE_MAX = 5 * 1024 * 1024;
const TYPES: Record<string, string> = {
  pdf: "application/pdf", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  csv: "text/csv", txt: "text/plain",
};

/** The type of an allowed file from its name and first bytes, or an error message. */
export function chatFileType(name: string, bytes: Uint8Array): { mime: string } | { error: string } {
  const ext = name.toLowerCase().split(".").pop() ?? "";
  const mime = TYPES[ext];
  if (!mime) return { error: "Attach a PDF, PNG, JPG, Excel (xlsx), Word (docx), CSV or text file." };
  if (bytes.length > CHAT_FILE_MAX) return { error: "The file is larger than 5 MB." };
  const b = (i: number) => bytes[i];
  const starts = {
    pdf: b(0) === 0x25 && b(1) === 0x50 && b(2) === 0x44 && b(3) === 0x46,
    png: b(0) === 0x89 && b(1) === 0x50 && b(2) === 0x4e && b(3) === 0x47,
    jpg: b(0) === 0xff && b(1) === 0xd8 && b(2) === 0xff,
    zip: b(0) === 0x50 && b(1) === 0x4b && b(2) === 0x03 && b(3) === 0x04,
  };
  const ok = ext === "pdf" ? starts.pdf : ext === "png" ? starts.png : ext === "jpg" || ext === "jpeg" ? starts.jpg : ext === "xlsx" || ext === "docx" ? starts.zip
    : !bytes.slice(0, 4096).includes(0); // csv / txt: plain text
  return ok ? { mime } : { error: `The file does not look like a real .${ext} file.` };
}

const safeName = (n: string) => n.replace(/[^\w.\- ()]/g, "_").slice(0, 120) || "file";

export async function sendChat(db: DB, tenantId: number, side: "company" | "developer", userId: number, body: string, file?: { name: string; bytes: Uint8Array }) {
  const text = body.trim().slice(0, 4000);
  const hasFile = !!file && file.bytes.length > 0;
  if (!text && !hasFile) throw new UserError("Write a message or attach a file.");
  const [t] = await db.select({ name: tenants.name }).from(tenants).where(eq(tenants.id, tenantId));
  if (!t) throw new UserError("Company not found.");
  let fileId: number | null = null;
  if (hasFile) {
    const kind = chatFileType(file!.name, file!.bytes);
    if ("error" in kind) throw new UserError(kind.error);
    [{ id: fileId }] = await db.insert(chatFiles).values({ tenantId, name: safeName(file!.name), mime: kind.mime, size: file!.bytes.length, data: Buffer.from(file!.bytes).toString("base64") }).returning({ id: chatFiles.id });
  }
  const [m] = await db.insert(chatMessages).values({ tenantId, side, userId, body: text, fileId }).returning();
  const preview = text || `Sent a file: ${safeName(file!.name)}`;
  // one notification per unread stretch: dedupe on the first unread message of the other side
  const [firstUnread] = await db.select({ id: chatMessages.id }).from(chatMessages)
    .where(and(eq(chatMessages.tenantId, tenantId), eq(chatMessages.side, side), isNull(chatMessages.readAt))).orderBy(asc(chatMessages.id)).limit(1);
  const key = `chat-${tenantId}-${side}-${firstUnread?.id ?? m.id}`;
  if (side === "company") await notifyDevelopers(db, { kind: "chat", title: `Message from ${t.name}`, body: preview, link: `/admin/chat/${tenantId}`, dedupeKey: key }, { tenantId });
  else await notifyCompany(db, tenantId, { kind: "chat", title: "Message from the ComplyHub team", body: preview, link: "/chat", dedupeKey: key });
  return m;
}

/** The conversation, oldest first; marks the other side's messages read. */
export async function readChat(db: DB, tenantId: number, viewer: "company" | "developer", limit = 300) {
  await db.update(chatMessages).set({ readAt: new Date() }).where(and(eq(chatMessages.tenantId, tenantId), ne(chatMessages.side, viewer), isNull(chatMessages.readAt)));
  const rows = await db.select({ m: chatMessages, fileName: chatFiles.name, fileSize: chatFiles.size }).from(chatMessages).leftJoin(chatFiles, eq(chatFiles.id, chatMessages.fileId))
    .where(eq(chatMessages.tenantId, tenantId)).orderBy(desc(chatMessages.id)).limit(limit);
  return rows.reverse();
}

/** Unread messages from the other side. tenantId null (developers): across every company. */
export async function chatUnread(db: DB, viewer: "company" | "developer", tenantId: number | null) {
  const [r] = await db.select({ n: sql<number>`count(*)::int` }).from(chatMessages)
    .where(and(ne(chatMessages.side, viewer), isNull(chatMessages.readAt), tenantId == null ? undefined : eq(chatMessages.tenantId, tenantId)));
  return r.n;
}

/** Developer Admin: companies with a conversation, newest first, with the last message and unread counts. */
export async function chatInbox(db: DB) {
  return (await db.execute(sql`
    select t.id as "tenantId", t.name as company, l.created_at as last, l.body as "lastBody", l.side as "lastSide", (l.file_id is not null) as "lastFile",
      (select count(*) from chat_messages u where u.tenant_id = t.id and u.side = 'company' and u.read_at is null)::int as unread
    from tenants t
    join lateral (select m.created_at, m.body, m.side, m.file_id from chat_messages m where m.tenant_id = t.id order by m.id desc limit 1) l on true
    order by l.created_at desc`)) as unknown as { tenantId: number; company: string; last: Date; lastBody: string; lastSide: string; lastFile: boolean; unread: number }[];
}

/** A file, only for its own company (tenantId) or the developers (null). */
export async function chatFile(db: DB, id: number, tenantId: number | null) {
  const [f] = await db.select().from(chatFiles).where(and(eq(chatFiles.id, id), tenantId == null ? undefined : eq(chatFiles.tenantId, tenantId)));
  return f ?? null;
}
