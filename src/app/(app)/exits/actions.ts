"use server";
import { and, eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { audit, requireWriter } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { exits } from "@/lib/db/schema";
import { approveExit, cancelExit, completeExit, payExit, reviseSalary, startExit } from "@/lib/services/people";
import { assertPlacementInSites, parseDate } from "@/lib/services/records";

const fail = (path: string, m: string) => redirect(`${path}?err=${encodeURIComponent(m)}`);

export async function exitAction(fd: FormData) {
  const u = await requireWriter("exits");
  const placementId = Number(fd.get("placementId"));
  const exitDate = parseDate(String(fd.get("exitDate") ?? ""));
  if (!placementId || !exitDate || exitDate === "invalid") fail("/exits", "Pick the worker and the last working date.");
  if (fd.get("intent") === "preview") {
    // show the full and final first; nothing is saved until "Start the exit"
    const q = new URLSearchParams({ pv: String(placementId), exitDate: exitDate!, exitReason: String(fd.get("exitReason") ?? ""),
      noticeDaysShort: String(Number(fd.get("noticeDaysShort") || 0)), remarks: String(fd.get("remarks") ?? "") });
    redirect(`/exits?${q}`);
  }
  let id = 0;
  try {
    await assertPlacementInSites(getDb(), u.tenantId, placementId, u.siteIds);
    const x = await startExit(getDb(), u.tenantId, {
      placementId, exitDate: exitDate!, exitReason: String(fd.get("exitReason") ?? ""), noticeDaysShort: Number(fd.get("noticeDaysShort") || 0),
      remarks: String(fd.get("remarks") ?? ""),
    }, u.name);
    id = x.id;
    await audit(u, "exit-start", "exits", x.id);
  } catch (e) {
    fail("/exits", (e as Error).message);
  }
  redirect(`/exits/${id}?ok=${encodeURIComponent("Exit started. Check the full and final, approve it, then mark the worker as exited.")}`);
}

const STEPS = {
  approve: "Exit approved. Mark the worker as exited when the last day is over.",
  complete: "Marked as exited: the placement is closed. The service certificate and the experience letter are ready below.",
  paid: "Settlement marked as paid.",
  cancel: "Exit cancelled. The worker stays active.",
} as const;

/** One step of the exit. The site's HR can do every step for their own site. */
export async function exitStepAction(id: number, step: keyof typeof STEPS) {
  const u = await requireWriter("exits");
  const db = getDb();
  let text: string = STEPS[step] ?? "";
  try {
    const [x] = await db.select({ p: exits.placementId, r: exits.exitReason }).from(exits).where(and(eq(exits.tenantId, u.tenantId), eq(exits.id, id)));
    await assertPlacementInSites(db, u.tenantId, x?.p ?? -1, u.siteIds);
    if (step === "approve") await approveExit(db, u.tenantId, id, u.name);
    else if (step === "complete") { await completeExit(db, u.tenantId, id, u.name); if (x.r === "Absconding") text = "Marked as exited: the placement is closed. No service or experience letter is given for absconding."; }
    else if (step === "paid") await payExit(db, u.tenantId, id);
    else if (step === "cancel") await cancelExit(db, u.tenantId, id);
    else throw new Error("Unknown step.");
    await audit(u, `exit-${step}`, "exits", id);
  } catch (e) { fail(`/exits/${id}`, (e as Error).message); }
  redirect(`${step === "cancel" ? "/exits" : `/exits/${id}`}?ok=${encodeURIComponent(text)}`);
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
