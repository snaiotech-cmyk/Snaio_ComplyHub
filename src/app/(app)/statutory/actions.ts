"use server";
import { redirect } from "next/navigation";
import { audit, requireCompanyAdmin, requireWriter } from "@/lib/auth";
import { canManageActs } from "@/lib/roles";
import { getDb } from "@/lib/db";
import { sendChat } from "@/lib/services/chat";
import { setSiteDoc } from "@/lib/services/site-docs";
import { addStateActs, chooseCentralAct, removeAct, saveAct, saveActDoc, setActOn, setDocOn } from "@/lib/services/statutory";
import { readActForm, readDocForm } from "@/lib/statutory-forms";

const enc = encodeURIComponent;

/** The Super Admin or a Division Manager (Site HRs only read the acts). */
async function requireActManager() {
  const u = await requireWriter();
  if (!canManageActs(u.role)) throw new Error("Only the Super Admin or a Division Manager can change acts and documents.");
  return u;
}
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
    const u = await requireActManager();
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
    const u = await requireActManager();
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
    const u = await requireActManager();
    const saved = await saveActDoc(getDb(), u.tenantId, actId, id, readDocForm(fd));
    await audit(u, id ? "act-doc-edit" : "act-doc-new", "act_documents", saved);
    to = `/statutory/documents/${saved}?ok=${enc("Document saved.")}`;
  } catch (e) {
    to = `${id ? `/statutory/documents/${id}` : `/statutory/acts/${actId}`}?err=${enc(msg(e))}`;
  }
  redirect(to);
}

// ------------------------------------------------------------------ Setup: switch acts and documents on or off

const back = (fd: FormData) => { const b = String(fd.get("back") ?? ""); return b.startsWith("/statutory") ? b : "/statutory?step=setup"; };
const withMsg = (to: string, k: "ok" | "err", m: string) => `${to}${to.includes("?") ? "&" : "?"}${k}=${enc(m)}`;

export async function setActOnAction(centralActId: number, fd: FormData) {
  const to = back(fd);
  const on = fd.get("on") === "1";
  let dest: string;
  try {
    const u = await requireActManager();
    await setActOn(getDb(), u.tenantId, centralActId, on, u.id);
    await audit(u, on ? "act-on" : "act-off", "acts", centralActId);
    dest = withMsg(to, "ok", on ? "Act switched on with its documents." : "Act switched off. Its history is kept.");
  } catch (e) {
    dest = withMsg(to, "err", msg(e));
  }
  redirect(dest);
}

export async function setDocOnAction(docId: number, fd: FormData) {
  const to = back(fd);
  const on = fd.get("on") === "1";
  let dest: string;
  try {
    const u = await requireActManager();
    await setDocOn(getDb(), u.tenantId, docId, on);
    await audit(u, on ? "act-doc-on" : "act-doc-off", "act_documents", docId);
    dest = withMsg(to, "ok", on ? "Document switched on." : "Document switched off.");
  } catch (e) {
    dest = withMsg(to, "err", msg(e));
  }
  redirect(dest);
}

export async function addStateAction(fd: FormData) {
  const state = String(fd.get("state") ?? "").trim();
  let dest: string;
  try {
    const u = await requireActManager();
    if (!state) throw new Error("Pick a state.");
    const n = await addStateActs(getDb(), u.tenantId, state, u.id);
    await audit(u, "act-state", "acts", undefined, state);
    dest = `/statutory?step=setup&ok=${enc(`${state}: ${n} acts switched on with their documents.`)}`;
  } catch (e) {
    dest = `/statutory?step=setup&err=${enc(msg(e))}`;
  }
  redirect(dest);
}

/** One act or document, on or off for one site. */
export async function setSiteDocAction(siteId: number, kind: "act" | "doc", refId: number, fd: FormData) {
  const on = fd.get("on") === "1";
  let dest = `/statutory/sites/${Number(siteId)}`;
  try {
    const u = await requireActManager();
    if (u.siteIds && !u.siteIds.includes(siteId)) throw new Error("This is not one of your sites.");
    await setSiteDoc(getDb(), u.tenantId, siteId, kind === "act" ? "act" : "doc", refId, on);
    await audit(u, on ? "site-doc-on" : "site-doc-off", "sites", siteId, `${kind} ${refId}`);
    dest = withMsg(dest, "ok", `Switched ${on ? "on" : "off"} for this site.`);
  } catch (e) {
    dest = withMsg(dest, "err", msg(e));
  }
  redirect(dest);
}

/** Asks the Developer Admin for an act or a document that is not in the master. */
export async function requestDocAction(fd: FormData) {
  const s = (k: string, n: number) => String(fd.get(k) ?? "").trim().slice(0, n);
  let dest: string;
  try {
    const u = await requireActManager();
    const name = s("name", 200);
    if (!name) throw new Error("Write which act or document you need.");
    await sendChat(getDb(), u.tenantId, "company", u.id, [`Please add this act or document: ${name}`, s("state", 60) && `State: ${s("state", 60)}`, s("note", 500) && `Why: ${s("note", 500)}`].filter(Boolean).join("\n"));
    await audit(u, "act-request", "acts", undefined, name);
    dest = `/statutory?step=setup&ok=${enc("Request sent to the ComplyHub team. The answer comes in Chat with us.")}`;
  } catch (e) {
    dest = `/statutory?step=setup&err=${enc(msg(e))}`;
  }
  redirect(dest);
}
