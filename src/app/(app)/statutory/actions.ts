"use server";
import { redirect } from "next/navigation";
import { audit, requireMasterWriter, requireCompanyAdmin } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { chooseCentralAct, removeAct, saveAct, saveActDoc } from "@/lib/services/statutory";
import { readActForm, readDocForm } from "@/lib/statutory-forms";

const enc = encodeURIComponent;
const msg = (e: unknown) => (e as Error).message;

/** An admin adds a central act to the company, or says "not now". */
export async function chooseActAction(centralActId: number, choice: "added" | "declined") {
  let to = "/statutory";
  try {
    const u = await requireCompanyAdmin();
    const id = await chooseCentralAct(getDb(), u.tenantId, centralActId, choice, u.id);
    await audit(u, choice === "added" ? "act-add" : "act-decline", "acts", id ?? centralActId);
    to = id ? `/statutory/acts/${id}?ok=${enc("Act added to your company. Its documents are listed below.")}` : `/statutory?ok=${enc("Noted. You can still add it later from \"Acts you did not add\".")}`;
  } catch (e) {
    to = `/statutory?err=${enc(msg(e))}`;
  }
  redirect(to);
}

export async function saveActAction(id: number | null, fd: FormData) {
  let to: string;
  try {
    const u = await requireMasterWriter();
    const saved = await saveAct(getDb(), u.tenantId, id, readActForm(fd));
    await audit(u, id ? "act-edit" : "act-new", "acts", saved);
    to = `/statutory/acts/${saved}?ok=${enc(id ? "Act saved." : "Act added. Now add its documents.")}`;
  } catch (e) {
    to = `${id ? `/statutory/acts/${id}` : "/statutory/acts/new"}?err=${enc(msg(e))}`;
  }
  redirect(to);
}

export async function removeActAction(id: number) {
  let to: string;
  try {
    const u = await requireMasterWriter();
    const r = await removeAct(getDb(), u.tenantId, id);
    await audit(u, "act-remove", "acts", id);
    to = `/statutory?ok=${enc(r === "deleted" ? "Act deleted." : "Act switched off. Its history is kept.")}`;
  } catch (e) {
    to = `/statutory/acts/${id}?err=${enc(msg(e))}`;
  }
  redirect(to);
}

export async function saveDocAction(actId: number, id: number | null, fd: FormData) {
  let to: string;
  try {
    const u = await requireMasterWriter();
    const saved = await saveActDoc(getDb(), u.tenantId, actId, id, readDocForm(fd));
    await audit(u, id ? "act-doc-edit" : "act-doc-new", "act_documents", saved);
    to = `/statutory/documents/${saved}?ok=${enc("Document saved.")}`;
  } catch (e) {
    to = `${id ? `/statutory/documents/${id}` : `/statutory/acts/${actId}`}?err=${enc(msg(e))}`;
  }
  redirect(to);
}
