import type { ChatRow } from "@/components/chat-view";

/** The rows readChat returns, in the shape the chat screen takes. */
export function toChatRows(rows: { m: { id: number; side: string; body: string; fileId: number | null; readAt: Date | null; createdAt: Date }; fileName: string | null; fileSize: number | null }[]): ChatRow[] {
  return rows.map(({ m, fileName, fileSize }) => ({ id: m.id, side: m.side, body: m.body, fileId: m.fileId, fileName, fileSize, read: !!m.readAt, at: m.createdAt.toISOString() }));
}
