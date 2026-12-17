"use server";
import { and, eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { audit, requireWriter } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { exits } from "@/lib/db/schema";
import { recordExit, reviseSalary } from "@/lib/services/people";
import { canApprove } from "@/lib/roles";
import { assertPlacementInSites, parseDate } from "@/lib/services/records";

const fail = (path: string, m: string) => redirect(`${path}?err=${encodeURIComponent(m)}`);

export async function exitAction(fd: FormData) {
  const u = await requireWriter("exits");
  const placementId = Number(fd.get("placementId"));
  const exitDate = parseDate(String(fd.get("exitDate") ?? ""));
  if (!placementId || !exitDate || exitDate === "invalid") fail("/exits", "Pick the worker and the last working date.");
  if (fd.get("intent") === "preview") {
    // show the full and final first; nothing is saved until "Record exit"
    const q = new URLSearchParams({ pv: String(placementId), exitDate: exitDate!, exitReason: String(fd.get("exitReason") ?? ""),
      noticeDaysShort: String(Number(fd.get("noticeDaysShort") || 0)), remarks: String(fd.get("remarks") ?? "") });
    redirect(`/exits?${q}`);
  }
  let id = 0;
  try {
    await assertPlacementInSites(getDb(), u.tenantId, placementId, u.siteIds);
    const x = await recordExit(getDb(), u.tenantId, {
      placementId, exitDate: exitDate!, exitReason: String(fd.get("exitReason") ?? ""), noticeDaysShort: Number(fd.get("noticeDaysShort") || 0),
      remarks: String(fd.get("remarks") ?? ""),
    });
    id = x.id;
    await audit(u, "exit", "exits", x.id);
  } catch (e) {
    fail("/exits", (e as Error).message);
  }
  redirect(`/exits/${id}?ok=${encodeURIComponent("Exit recorded and full and final calculated.")}`);
}

export async function exitStatusAction(id: number, fd: FormData) {
  const u = await requireWriter("exits");
  const status = String(fd.get("status"));
  if (!["Calculated", "Approved", "Paid"].includes(status)) fail(`/exits/${id}`, "Unknown status.");
  if (status !== "Calculated" && !canApprove(u.role)) fail(`/exits/${id}`, "Your admin or division manager approves full and final.");
  const [x] = await getDb().select({ p: exits.placementId }).from(exits).where(and(eq(exits.tenantId, u.tenantId), eq(exits.id, id)));
  try { await assertPlacementInSites(getDb(), u.tenantId, x?.p ?? -1, u.siteIds); } catch (e) { fail("/exits", (e as Error).message); }
  await getDb().update(exits).set({ status }).where(and(eq(exits.tenantId, u.tenantId), eq(exits.id, id)));
  await audit(u, "exit-status", "exits", id, status);
  redirect(`/exits/${id}?ok=${encodeURIComponent(`Marked ${status}.`)}`);
}

export async function revisionAction(fd: FormData) {
  const u = await requireWriter("exits");
  const d = parseDate(String(fd.get("effectiveFrom") ?? ""));
  const placementId = Number(fd.get("placementId"));
  const reason = String(fd.get("reason") ?? "");
  if (!placementId || !d || d === "invalid" || !reason) fail("/revisions", "Pick the worker, the date and the reason.");
  const num = (k: string) => Number(fd.get(k) || 0);
  let check = "";
  try {
    await assertPlacementInSites(getDb(), u.tenantId, placementId, u.siteIds);
    const row = await reviseSalary(getDb(), u.tenantId, {
      placementId, effectiveFrom: d!, reason, remarks: String(fd.get("remarks") ?? ""),
      basic: num("basic"), da: num("da"), hra: num("hra"), conveyance: num("conveyance"), special: num("special"), dailyRate: num("dailyRate"),
    });
    check = String(row.minWageCheck ?? "");
    await audit(u, "salary-revision", "placements", placementId);
  } catch (e) {
    fail("/revisions", (e as Error).message);
  }
  redirect(`/revisions?ok=${encodeURIComponent(`Salary revised. Minimum wage: ${check}. New rates apply from the next payroll run.`)}`);
}
