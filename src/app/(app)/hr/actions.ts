"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { audit, requireWriter } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { company } from "@/lib/services/outputs";
import { withinLimits } from "@/lib/services/plans";
import {
  convertToEmployee, createCandidate, dropCandidate, OFFER_PARTS, releaseOffer, saveOnboarding, setOfferAnswer, toOnboarding, updateRecruitment, type RecruitInput,
} from "@/lib/services/lifecycle";
import { headers } from "next/headers";
import type { LinkState } from "@/components/employment-form-link";
import { FORM_DAYS, issueEmploymentForm } from "@/lib/services/employment-form";
import { sendMail } from "@/lib/services/mail";
import type { SaveState } from "../r/actions";

const go = (path: string, k: "ok" | "err", m: string) => redirect(`${path}${path.includes("?") ? "&" : "?"}${k}=${encodeURIComponent(m)}`);
const msg = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong.");

function recruitInput(fd: FormData): RecruitInput {
  const s = (k: string) => String(fd.get(k) ?? "");
  return {
    name: s("name"), email: s("email"), contactNo: s("contactNo"), source: s("source"), position: s("position"),
    departmentId: Number(s("departmentId")) || null, siteId: Number(s("siteId")) || null, expectedJoining: s("expectedJoining") || null, notes: s("notes"),
    offer: Object.fromEntries(OFFER_PARTS.map((p) => [p.key, Number(s(`offer_${p.key}`)) || 0])),
  };
}

export async function addCandidateAction(fd: FormData) {
  const u = await requireWriter("joining");
  let id = 0;
  try {
    id = (await createCandidate(getDb(), u.tenantId, recruitInput(fd), u.id, u.siteIds)).id;
    await audit(u, "candidate-add", "candidates", id, String(fd.get("name")));
  } catch (e) { go("/hr", "err", msg(e)); }
  go(`/hr/${id}`, "ok", "Candidate added to recruitment. Release the offer letter when the terms are agreed.");
}

export async function saveRecruitmentAction(id: number, fd: FormData) {
  const u = await requireWriter("joining");
  try { await updateRecruitment(getDb(), u.tenantId, id, recruitInput(fd), u.siteIds); } catch (e) { go(`/hr/${id}`, "err", msg(e)); }
  revalidatePath(`/hr/${id}`);
  go(`/hr/${id}`, "ok", "Saved.");
}

export async function offerAction(id: number, what: "release" | "accept" | "decline" | "onboard" | "drop") {
  const u = await requireWriter("joining");
  const db = getDb();
  let text = "";
  try {
    if (what === "release") {
      const c = await company(db, u.tenantId);
      const sent = await releaseOffer(db, u.tenantId, id, u.siteIds, c?.companyName ?? u.tenantName ?? "");
      text = sent ? "Offer letter released and emailed to the candidate." : "Offer letter released. The candidate has no email: print it and hand it over.";
    } else if (what === "accept" || what === "decline") {
      await setOfferAnswer(db, u.tenantId, id, what === "accept", u.siteIds);
      text = what === "accept" ? "Offer accepted. Convert the candidate to onboarding next." : "Offer marked as declined.";
    } else if (what === "onboard") {
      await toOnboarding(db, u.tenantId, id, u.siteIds);
      text = "Moved to onboarding. Fill in the details, tick the documents and the declarations, then convert to employee.";
    } else {
      await dropCandidate(db, u.tenantId, id, u.siteIds);
      text = "Candidate dropped.";
    }
    await audit(u, `candidate-${what}`, "candidates", id);
  } catch (e) { go(`/hr/${id}`, "err", msg(e)); }
  revalidatePath(`/hr/${id}`);
  go(what === "drop" ? "/hr" : `/hr/${id}`, "ok", text);
}

/** The onboarding form (joining fields + documents + declarations). */
export async function onboardingAction(id: number, _: SaveState, fd: FormData): Promise<SaveState> {
  const raw: Record<string, string> = {};
  for (const [k, v] of fd.entries()) if (typeof v === "string") raw[k] = v;
  try {
    const u = await requireWriter("joining");
    const checked = Object.keys(raw).filter((k) => k.startsWith("chk_") && raw[k] === "on").map((k) => k.slice(4));
    await saveOnboarding(getDb(), u.tenantId, id, raw, checked.filter((k) => k !== "policies" && k !== "nda"), { policies: raw.chk_policies === "on", nda: raw.chk_nda === "on" }, u.siteIds);
    await audit(u, "onboarding-save", "candidates", id);
  } catch (e) {
    return { errors: [msg(e)], values: raw };
  }
  revalidatePath(`/hr/${id}`);
  redirect(`/hr/${id}?ok=${encodeURIComponent("Onboarding details saved.")}`);
}

/** Employment form: a private link, emailed when the person has an email and always shown to copy. */
export async function employmentFormAction(id: number): Promise<LinkState> {
  const u = await requireWriter("joining");
  const db = getDb();
  try {
    const f = await issueEmploymentForm(db, u.tenantId, id, u.siteIds);
    const origin = process.env.APP_URL?.replace(/\/+$/, "") || (await headers()).get("origin") || "";
    const link = `${origin}/join/${f.token}`, name = (await company(db, u.tenantId))?.companyName ?? u.tenantName ?? "";
    await audit(u, "employment-form-send", "candidates", id);
    const sent = f.email ? await sendMail(db, { tenantId: u.tenantId, to: f.email, secret: true, subject: `Employment form: ${name}`,
      text: `Dear ${f.name},\n\nWelcome to ${name}. Please fill in your employment form here:\n\n${link}\n\nThe link is only for you and works for ${FORM_DAYS} days. Keep your Aadhaar, PAN and bank passbook with you while filling it in.\n\n${name}\n` }) : null;
    revalidatePath(`/hr/${id}`);
    return { link, note: sent === "sent" ? `Emailed to ${f.email}.` : f.email ? "The email could not be sent. Copy the link and send it yourself." : "No email is recorded. Copy the link and send it yourself." };
  } catch (e) { return { error: msg(e) }; }
}

export async function convertAction(id: number) {
  const u = await requireWriter("joining");
  let empId = 0;
  try {
    const tenantId = u.tenantId;
    empId = (await withinLimits(getDb(), tenantId, ["employees"], (tx) => convertToEmployee(tx, tenantId, id, u.siteIds))).employeeId;
    await audit(u, "candidate-convert", "candidates", id, `employee ${empId}`);
  } catch (e) { go(`/hr/${id}`, "err", msg(e)); }
  go(`/employees/${empId}`, "ok", "Converted to employee. The full record is below; the joining documents are carried over.");
}
