"use server";
import { redirect } from "next/navigation";
import { audit, requireWriter } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { addFile, removeFile, verifyFile, type FileOwner } from "@/lib/services/employee-files";

const ownerOf = (o: FileOwner): FileOwner => ({ kind: o?.kind === "employee" ? "employee" : "candidate", id: Number(o?.id) || -1 });
/** Back to the screen the upload was made on. */
const back = (o: FileOwner, joiningId: number | null, k: "ok" | "err", m: string): never => {
  const path = Number(joiningId) > 0 ? `/joining/${Number(joiningId)}?` : o.kind === "candidate" ? `/hr/${o.id}?` : `/employees/${o.id}?tab=documents&`;
  redirect(`${path}${k}=${encodeURIComponent(m)}`);
};

export async function addFileAction(owner: FileOwner, joiningId: number | null, fd: FormData) {
  const u = await requireWriter("joining");
  const o = ownerOf(owner);
  let text = "";
  try {
    const file = fd.get("file");
    if (!(file instanceof File) || !file.size) throw new Error("Choose a file to upload.");
    if (file.size > 5 * 1024 * 1024) throw new Error("The file is larger than 5 MB.");
    const f = await addFile(getDb(), u.tenantId, o, { docKey: String(fd.get("docKey") ?? ""), label: String(fd.get("label") ?? ""), name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) }, u.id, u.siteIds);
    await audit(u, "document-upload", o.kind === "candidate" ? "candidates" : "employees", o.id, f.label);
    text = `${f.label} uploaded.`;
  } catch (e) { back(o, joiningId, "err", (e as Error).message); }
  back(o, joiningId, "ok", text);
}

export async function fileAction(owner: FileOwner, joiningId: number | null, id: number, what: "verify" | "unverify" | "remove") {
  const u = await requireWriter("joining");
  const o = ownerOf(owner);
  let text = "";
  try {
    if (what === "remove") text = `${await removeFile(getDb(), u.tenantId, Number(id), u.siteIds)} removed.`;
    else {
      await verifyFile(getDb(), u.tenantId, Number(id), what === "verify", u.name, u.siteIds);
      text = what === "verify" ? "Document marked as verified." : "Verification taken back.";
    }
    await audit(u, `document-${what}`, o.kind === "candidate" ? "candidates" : "employees", o.id, `file ${id}`);
  } catch (e) { back(o, joiningId, "err", (e as Error).message); }
  back(o, joiningId, "ok", text);
}
