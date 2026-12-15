"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { audit, requireWriter } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { canMark, MONTH_STEPS } from "@/lib/guide";
import { monthGuideFor } from "@/lib/services/guide";
import { markTask, unmarkTask } from "@/lib/services/tasks";

const back = (ym: string, k: "ok" | "err", m: string) => redirect(`/guide?ym=${ym}&${k}=${encodeURIComponent(m)}`);

/** Marks a step done by hand (TDS paid, owner sign-off, sent to auditor...). */
export async function markStepAction(year: number, month: number, key: string, fd: FormData) {
  const u = await requireWriter("payroll");
  const ym = `${year}-${String(month).padStart(2, "0")}`;
  const step = MONTH_STEPS.find((s) => s.key === key);
  if (!step || !canMark(step, u.role)) back(ym, "err", step?.ownerOnly ? "Only the owner can sign off a month." : "This step is done from its own screen.");
  const db = getDb();
  const { steps } = await monthGuideFor(db, u.tenantId, year, month);
  const view = steps.find((s) => s.key === key)!;
  if (view.state === "waiting") back(ym, "err", `Finish the earlier steps first: ${view.after.map((a) => MONTH_STEPS.find((s) => s.key === a)?.title).join(", ")}.`);
  const note = String(fd.get("note") ?? "").trim().slice(0, 500) || null;
  if (key === "auditor" && !note) back(ym, "err", "Write who it was sent to (auditor or client name) and how.");
  await markTask(db, u.tenantId, year, month, key, u.name, note);
  await audit(u, `guide-${key}`, "month_tasks", undefined, `${ym} ${note ?? ""}`);
  revalidatePath("/guide");
  revalidatePath("/dashboard");
  back(ym, "ok", `${step!.title}: done.`);
}

export async function unmarkStepAction(year: number, month: number, key: string) {
  const u = await requireWriter("payroll");
  const ym = `${year}-${String(month).padStart(2, "0")}`;
  const step = MONTH_STEPS.find((s) => s.key === key);
  if (!step || !canMark(step, u.role)) back(ym, "err", "Not allowed.");
  await unmarkTask(getDb(), u.tenantId, year, month, key);
  await audit(u, `guide-undo-${key}`, "month_tasks", undefined, ym);
  revalidatePath("/guide");
  back(ym, "ok", `${step!.title}: marked not done.`);
}
