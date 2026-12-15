"use server";
import { redirect } from "next/navigation";
import { audit, requireSuperAdmin } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { assignAct, ensureLibrary, offerAct, publishActs, removeAct, saveAct, saveActDoc } from "@/lib/services/statutory";
import { readActForm, readDocForm } from "@/lib/statutory-forms";

const enc = encodeURIComponent;
const msg = (e: unknown) => (e as Error).message;
const ids = (fd: FormData) => fd.getAll("tenant").map(Number).filter((n) => n > 0);

export async function saveCentralActAction(id: number | null, fd: FormData) {
  const u = await requireSuperAdmin();
  const db = getDb();
  let to: string;
  try {
    const saved = await saveAct(db, await ensureLibrary(db), id, readActForm(fd));
    await audit(u, id ? "central-act-edit" : "central-act-new", "acts", saved);
    to = `/admin/acts/${saved}?ok=${enc(id ? "Act saved. Use Publish changes on the library page to update companies that have it." : "Act added. Add its documents, then offer it to companies.")}`;
  } catch (e) {
    to = `${id ? `/admin/acts/${id}` : "/admin/acts/new"}?err=${enc(msg(e))}`;
  }
  redirect(to);
}

export async function removeCentralActAction(id: number) {
  const u = await requireSuperAdmin();
  const db = getDb();
  let to: string;
  try {
    const r = await removeAct(db, await ensureLibrary(db), id);
    await audit(u, "central-act-remove", "acts", id);
    to = `/admin/acts?ok=${enc(r === "deleted" ? "Act deleted." : "Act taken off the library. Companies that added it keep their copy.")}`;
  } catch (e) {
    to = `/admin/acts/${id}?err=${enc(msg(e))}`;
  }
  redirect(to);
}

export async function saveCentralDocAction(actId: number, id: number | null, fd: FormData) {
  const u = await requireSuperAdmin();
  const db = getDb();
  let to: string;
  try {
    const saved = await saveActDoc(db, await ensureLibrary(db), actId, id, readDocForm(fd));
    await audit(u, id ? "central-doc-edit" : "central-doc-new", "act_documents", saved);
    to = `/admin/acts/${actId}?ok=${enc("Document saved. Publish changes to update companies that have this act.")}`;
  } catch (e) {
    to = `${id ? `/admin/acts/${actId}/documents/${id}` : `/admin/acts/${actId}`}?err=${enc(msg(e))}`;
  }
  redirect(to);
}

/** Tells companies (all, or the ticked ones) that the act is available; their Super Admin chooses. */
export async function offerActAction(id: number, fd: FormData) {
  const u = await requireSuperAdmin();
  let to: string;
  try {
    const chosen = fd.get("to") === "chosen" ? ids(fd) : undefined;
    if (chosen && !chosen.length) throw new Error("Tick the companies to offer it to.");
    const n = await offerAct(getDb(), id, chosen);
    await audit(u, "central-act-offer", "acts", id, `${n} companies`);
    to = `/admin/acts/${id}?ok=${enc(`Offered to ${n} ${n === 1 ? "company" : "companies"} (in the app and by email). Companies that have it already or were told before are skipped.`)}`;
  } catch (e) {
    to = `/admin/acts/${id}?err=${enc(msg(e))}`;
  }
  redirect(to);
}

/** Adds the act straight into the ticked companies. */
export async function assignActAction(id: number, fd: FormData) {
  const u = await requireSuperAdmin();
  let to: string;
  try {
    const n = await assignAct(getDb(), id, ids(fd), u.id);
    await audit(u, "central-act-assign", "acts", id, `${n} companies`);
    to = `/admin/acts/${id}?ok=${enc(`Added to ${n} ${n === 1 ? "company" : "companies"}; their Super Admins were told.`)}`;
  } catch (e) {
    to = `/admin/acts/${id}?err=${enc(msg(e))}`;
  }
  redirect(to);
}

export async function publishActsAction() {
  const u = await requireSuperAdmin();
  const r = await publishActs(getDb());
  await audit(u, "central-acts-publish", "acts", undefined, JSON.stringify(r));
  redirect(`/admin/acts?ok=${enc(`Published: ${r.acts} acts updated, ${r.docsAdded} documents added, ${r.docsUpdated} updated, ${r.docsRetired} switched off; ${r.skipped} left alone because the company changed them.`)}`);
}
