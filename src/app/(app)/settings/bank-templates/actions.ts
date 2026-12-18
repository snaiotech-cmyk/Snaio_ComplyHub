"use server";
import { redirect } from "next/navigation";
import { audit, requireWriter } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { canManageMasters } from "@/lib/roles";
import { addBankTemplate, removeBankTemplate, saveBankColumns } from "@/lib/services/bank-templates";

const PATH = "/settings/bank-templates";
async function manager() {
  const u = await requireWriter("statutory-files");
  if (!canManageMasters(u.role)) throw new Error("Only the Super Admin changes the bank templates.");
  return u;
}
const s = (fd: FormData, k: string) => String(fd.get(k) ?? "");

export async function addBankTemplateAction(fd: FormData) {
  let to: string;
  try {
    const u = await manager();
    const f = fd.get("file");
    if (!(f instanceof File) || !f.size) throw new Error("Choose the bank's template.");
    if (f.size > 2 * 1024 * 1024) throw new Error("The template is larger than 2 MB.");
    const id = await addBankTemplate(getDb(), u.tenantId, { bankName: s(fd, "bankName"), fileName: f.name, bytes: new Uint8Array(await f.arrayBuffer()), debitAccount: s(fd, "debitAccount"), paymentMode: s(fd, "paymentMode") });
    await audit(u, "bank-template-add", "bank_templates", id);
    to = `${PATH}?open=${id}&ok=${encodeURIComponent("Template uploaded. Check which salary detail goes in each column, then save.")}`;
  } catch (e) { to = `${PATH}?err=${encodeURIComponent((e as Error).message)}`; }
  redirect(to);
}

export async function bankTemplateAction(id: number, fd: FormData) {
  let to: string;
  try {
    const u = await manager();
    if (s(fd, "what") === "remove") {
      await removeBankTemplate(getDb(), u.tenantId, id);
      to = `${PATH}?ok=${encodeURIComponent("Template removed.")}`;
    } else {
      const columns: Record<string, string> = {};
      for (const [k, v] of fd.entries()) if (k.startsWith("col_") && typeof v === "string" && v) columns[k.slice(4)] = v === "=" ? `=${s(fd, `txt_${k.slice(4)}`).trim()}` : v;
      await saveBankColumns(getDb(), u.tenantId, id, { columns, debitAccount: s(fd, "debitAccount"), paymentMode: s(fd, "paymentMode") });
      to = `${PATH}?ok=${encodeURIComponent("Saved. Download the filled file under Registers and files, next to the bank salary file.")}`;
    }
    await audit(u, s(fd, "what") === "remove" ? "bank-template-remove" : "bank-template-save", "bank_templates", id);
  } catch (e) { to = `${PATH}?open=${id}&err=${encodeURIComponent((e as Error).message)}`; }
  redirect(to);
}
