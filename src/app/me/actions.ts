"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { audit, requireEmployee } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { checkInOut, saveDeclaration } from "@/lib/services/portal";
import { requestAttendance, requestLeave } from "@/lib/services/approvals";

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Check in or out; the phone's location is sent by the browser when the worker allows it. */
export async function checkAction(kind: "in" | "out", fd: FormData) {
  const u = await requireEmployee();
  if (u.viewAs) redirect(`/me?err=${encodeURIComponent("You are only viewing this employee's portal; check-in is for the employee.")}`);
  const loc = { lat: Number(fd.get("lat")) || null, lng: Number(fd.get("lng")) || null };
  let text = "";
  try {
    const r = await checkInOut(getDb(), u.tenantId, u.employeeId, kind, loc);
    await audit(u, kind === "in" ? "check-in" : "check-out", "checkins", r.id);
    text = kind === "in" ? "Checked in. Have a good day!" : "Checked out. See you tomorrow.";
  } catch (e) {
    redirect(`/me?err=${encodeURIComponent(msg(e))}`);
  }
  revalidatePath("/me");
  redirect(`/me?ok=${encodeURIComponent(text)}`);
}

export async function declarationAction(fd: FormData) {
  const u = await requireEmployee();
  if (u.viewAs) redirect(`/me/profile?err=${encodeURIComponent("You are only viewing this employee's portal; the employee fills in the declaration.")}`);
  try {
    await saveDeclaration(getDb(), u.tenantId, u.employeeId, {
      taxRegime: String(fd.get("taxRegime") ?? ""), declared80C: Number(fd.get("declared80C") ?? 0), otherDeclarations: Number(fd.get("otherDeclarations") ?? 0),
    });
    await audit(u, "tax-declaration", "employees", u.employeeId);
  } catch (e) {
    redirect(`/me/profile?err=${encodeURIComponent(msg(e))}`);
  }
  revalidatePath("/me/profile");
  redirect(`/me/profile?ok=${encodeURIComponent("Saved. Payroll uses it for tax from the next month's run.")}`);
}

/** The employee asks for leave or a corrected day; it waits in the Site HR's approvals. */
export async function portalRequestAction(kind: "leave" | "attendance", fd: FormData) {
  const u = await requireEmployee();
  if (u.viewAs) redirect(`/me/requests?err=${encodeURIComponent("You are only viewing this employee's portal.")}`);
  const s = (k: string) => String(fd.get(k) ?? "");
  try {
    if (kind === "leave") await requestLeave(getDb(), u.tenantId, { employeeId: u.employeeId, leaveType: s("leaveType"), from: s("from"), to: s("to") || s("from"), reason: s("reason") }, u.id, { approveNow: false, siteIds: null });
    else await requestAttendance(getDb(), u.tenantId, { employeeId: u.employeeId, day: s("day"), code: s("code"), reason: s("reason") }, u.id, { approveNow: false, siteIds: null });
    await audit(u, kind === "leave" ? "leave-request" : "attendance-request", kind);
  } catch (e) {
    redirect(`/me/requests?err=${encodeURIComponent(msg(e))}`);
  }
  revalidatePath("/me/requests");
  redirect(`/me/requests?ok=${encodeURIComponent("Sent. Your HR will approve it; you will see the answer here.")}`);
}
