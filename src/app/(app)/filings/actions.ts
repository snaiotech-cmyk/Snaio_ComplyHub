"use server";
import { redirect } from "next/navigation";
import { audit, requireWriter } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { FILING_KINDS } from "@/lib/filings";
import { isScopedRole } from "@/lib/roles";
import { addFiling, removeFiling } from "@/lib/services/filings";

async function filer() {
  const u = await requireWriter("statutory-files");
  if (isScopedRole(u.role)) throw new Error("PF and ESI are filed for the whole company by the Super Admin.");
  return u;
}

export async function addFilingAction(ym: string, kind: string, fd: FormData) {
  let to: string;
  try {
    const u = await filer();
    const f = fd.get("file");
    if (!(f instanceof File) || !f.size) throw new Error("Choose a file to upload.");
    if (f.size > 5 * 1024 * 1024) throw new Error("The file is larger than 5 MB.");
    const s = (k: string) => String(fd.get(k) ?? "");
    const r = await addFiling(getDb(), u.tenantId, { year: Number(ym.slice(0, 4)), month: Number(ym.slice(5)), kind, name: f.name, bytes: new Uint8Array(await f.arrayBuffer()), amount: s("amount"), refNo: s("refNo"), paidOn: s("paidOn") }, u.name);
    await audit(u, "filing-upload", "filing_files", r.id, `${ym} ${kind}`);
    to = `/filings?ym=${ym}&ok=${encodeURIComponent(`${FILING_KINDS.find((k) => k.key === kind)!.label} uploaded.`)}`;
  } catch (e) { to = `/filings?ym=${ym}&err=${encodeURIComponent((e as Error).message)}`; }
  redirect(to);
}

export async function removeFilingAction(ym: string, id: number) {
  let to: string;
  try {
    const u = await filer();
    const name = await removeFiling(getDb(), u.tenantId, id);
    await audit(u, "filing-remove", "filing_files", id, `${ym} ${name}`);
    to = `/filings?ym=${ym}&ok=${encodeURIComponent("File removed.")}`;
  } catch (e) { to = `/filings?ym=${ym}&err=${encodeURIComponent((e as Error).message)}`; }
  redirect(to);
}
