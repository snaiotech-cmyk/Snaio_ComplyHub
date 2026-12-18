"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { audit, requireWriter } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { decideAttendance, decideLeave, decideSite, requestAttendance, requestLeave } from "@/lib/services/approvals";

const go = (path: string, k: "ok" | "err", m: string) => redirect(`${path}${path.includes("?") ? "&" : "?"}${k}=${encodeURIComponent(m)}`);
const msg = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong.");

export async function decideAction(kind: "leave" | "attendance" | "site", id: number, approve: boolean, fd: FormData) {
  const u = await requireWriter("approvals");
  const a = { id: u.id, tenantId: u.tenantId, role: u.role, siteIds: u.siteIds, features: u.features };
  const note = String(fd.get("note") ?? "");
  try {
    if (kind === "leave") await decideLeave(getDb(), a, id, approve, note);
    else if (kind === "attendance") await decideAttendance(getDb(), a, id, approve, note);
    else await decideSite(getDb(), a, id, approve);
    await audit(u, `${kind}-${approve ? "approve" : "reject"}`, kind, id, note);
  } catch (e) { go("/approvals", "err", msg(e)); }
  revalidatePath("/approvals");
  go("/approvals", "ok", approve ? "Approved." : "Rejected.");
}

/** HR enters leave or a corrected day for an employee (no approval needed: HR runs the site). */
export async function hrEntryAction(kind: "leave" | "attendance", fd: FormData) {
  const u = await requireWriter("payroll");
  const s = (k: string) => String(fd.get(k) ?? "");
  const employeeId = Number(s("employeeId"));
  try {
    if (!employeeId) throw new Error("Pick the employee.");
    if (kind === "leave") await requestLeave(getDb(), u.tenantId, { employeeId, leaveType: s("leaveType"), from: s("from"), to: s("to") || s("from"), reason: s("reason") }, u.id, { approveNow: true, siteIds: u.siteIds });
    else await requestAttendance(getDb(), u.tenantId, { employeeId, day: s("day"), code: s("code"), reason: s("reason") }, u.id, { approveNow: true, siteIds: u.siteIds });
    await audit(u, kind === "leave" ? "leave-entry" : "attendance-entry", kind, employeeId);
  } catch (e) { go("/leave", "err", msg(e)); }
  revalidatePath("/leave");
  go("/leave", "ok", kind === "leave" ? "Leave entered and marked in the daily attendance." : "Day corrected in the daily attendance.");
}
