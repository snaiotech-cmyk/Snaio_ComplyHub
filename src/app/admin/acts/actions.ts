"use server";
import { and, eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { audit, requireSuperAdmin } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { actDocuments, acts } from "@/lib/db/schema";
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
    to = `/admin/acts/${saved}?ok=${enc(id ? "Act saved. Press Publish changes on the master page to update every company that has it." : "Act added. Add its documents, then offer it to companies.")}`;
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

/** Tells companies (all, or the ticked ones) that the act is available; their admin chooses. */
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
  redirect(`/admin/acts?ok=${enc(`Published: ${r.acts} acts updated, ${r.docsAdded} documents added, ${r.docsUpdated} updated, ${r.docsRetired} documents and ${r.actsOff} acts switched off; ${r.skipped} left alone because the company changed them.`)}`);
}

const backTo = (fd: FormData, fallback: string) => { const b = String(fd.get("back") ?? ""); return b.startsWith("/admin/acts") ? b : fallback; };
const withMsg = (to: string, k: "ok" | "err", m: string) => `${to}${to.includes("?") ? "&" : "?"}${k}=${enc(m)}`;

/** Switches a master act on or off, and publishes it at once: every company's copy follows (switched off, or back in the master). */
export async function setCentralActOnAction(id: number, fd: FormData) {
  const u = await requireSuperAdmin();
  const db = getDb();
  const on = fd.get("on") === "1";
  const to = backTo(fd, "/admin/acts");
  let dest: string;
  try {
    const platformId = await ensureLibrary(db);
    await db.update(acts).set({ active: on, updatedAt: new Date() }).where(and(eq(acts.tenantId, platformId), eq(acts.id, id)));
    const r = await publishActs(db);
    await audit(u, on ? "central-act-on" : "central-act-off", "acts", id);
    dest = withMsg(to, "ok", on ? "Act switched on in the master. Companies with sites in its state get it on their next visit." : `Act switched off for every company (${r.actsOff} copies).`);
  } catch (e) {
    dest = withMsg(to, "err", msg(e));
  }
  redirect(dest);
}

/** Switches one master document on or off and publishes it to every company that has the act. */
export async function setCentralDocOnAction(id: number, fd: FormData) {
  const u = await requireSuperAdmin();
  const db = getDb();
  const on = fd.get("on") === "1";
  const to = backTo(fd, "/admin/acts");
  let dest: string;
  try {
    const platformId = await ensureLibrary(db);
    await db.update(actDocuments).set({ active: on }).where(and(eq(actDocuments.tenantId, platformId), eq(actDocuments.id, id)));
    const r = await publishActs(db);
    await audit(u, on ? "central-doc-on" : "central-doc-off", "act_documents", id);
    dest = withMsg(to, "ok", on ? `Document switched on; added for ${r.docsAdded} companies.` : `Document switched off for every company (${r.docsRetired} copies).`);
  } catch (e) {
    dest = withMsg(to, "err", msg(e));
  }
  redirect(dest);
}
