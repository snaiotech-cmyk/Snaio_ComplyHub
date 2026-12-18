"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { audit, requireCompanyAdmin, requireWriter } from "@/lib/auth";
import { approvePayrollStep, submitPayroll, tellApprovers } from "@/lib/services/approvals";
import { getDb } from "@/lib/db";
import { canApprove, isCompanyAdmin } from "@/lib/roles";
import { approveAttendance, assertPeriodInSites, importAttendance, openMonth, runPayroll, setPeriodStatus, UserError } from "@/lib/services/monthly";
import { getResource } from "@/lib/resources";
import { parseValues, refsForSubmit, saveRecord } from "@/lib/services/records";

const back = (path: string, kind: "ok" | "err", msg: string) => redirect(`${path}?${kind}=${encodeURIComponent(msg)}`);
const msg = (e: unknown) => (e instanceof UserError || e instanceof Error ? e.message : String(e));

export async function openMonthAction(fd: FormData) {
  const u = await requireWriter("payroll");
  const ym = String(fd.get("month") ?? "");
  const m = ym.match(/^(\d{4})-(\d{2})$/);
  if (!m) back("/monthly", "err", "Pick a month.");
  const n = await openMonth(getDb(), u.tenantId, Number(m![1]), Number(m![2]), u.siteIds ?? undefined);
  await audit(u, "open-month", "periods", undefined, ym);
  revalidatePath("/monthly");
  back("/monthly", "ok", n ? `Opened ${ym} for ${n} site(s).` : `${ym} was already open for every active site.`);
}

export async function uploadAttendanceAction(fd: FormData) {
  const u = await requireWriter("payroll");
  const file = fd.get("file");
  if (!(file instanceof File) || file.size === 0) back("/monthly", "err", "Choose the attendance CSV file.");
  const f = file as File;
  if (f.size > 10 * 1024 * 1024) back("/monthly", "err", "File is larger than 10 MB.");
  const r = await importAttendance(getDb(), u.tenantId, u.id, f.name, await f.text(), u.siteIds);
  await audit(u, "attendance-upload", "attendance_uploads", r.uploadId, `${f.name}: ${r.saved} saved, ${r.errors.length} errors`);
  revalidatePath("/monthly");
  redirect(`/monthly/uploads/${r.uploadId}`);
}

/** HR approves the month's attendance register (payroll can run after this). */
export async function approveAttendanceAction(periodId: number) {
  const u = await requireWriter("payroll");
  const path = `/monthly/${periodId}`;
  let text = "";
  try {
    await assertPeriodInSites(getDb(), u.tenantId, periodId, u.siteIds);
    const r = await approveAttendance(getDb(), u.tenantId, periodId, u.name);
    await audit(u, "attendance-approve", "periods", periodId, `${r.workers} workers`);
    text = `Attendance register approved for ${r.workers} workers. Now run payroll.`;
  } catch (e) {
    back(path, "err", msg(e));
  }
  revalidatePath(path);
  back(path, "ok", text);
}

export async function runPayrollAction(periodId: number) {
  const u = await requireWriter("payroll");
  const path = `/monthly/${periodId}`;
  let text = "";
  try {
    await assertPeriodInSites(getDb(), u.tenantId, periodId, u.siteIds);
    const r = await runPayroll(getDb(), u.tenantId, periodId);
    await audit(u, "run-payroll", "periods", periodId, `${r.workers} workers`);
    text = `Payroll done for ${r.workers} workers. Gross Rs ${r.gross.toLocaleString("en-IN")}, net Rs ${r.net.toLocaleString("en-IN")}.`;
  } catch (e) {
    back(path, "err", msg(e));
  }
  revalidatePath(path);
  back(path, "ok", text);
}

export async function runAllPayrollAction(fd: FormData) {
  const u = await requireWriter("payroll");
  const ids = fd.getAll("periodId").map(Number).filter(Boolean);
  let done = 0;
  const problems: string[] = [];
  for (const id of ids) {
    try {
      await assertPeriodInSites(getDb(), u.tenantId, id, u.siteIds);
      await runPayroll(getDb(), u.tenantId, id);
      done++;
    } catch (e) {
      problems.push(msg(e));
    }
  }
  await audit(u, "run-payroll-bulk", "periods", undefined, `${done} months`);
  revalidatePath("/monthly");
  back("/monthly", problems.length ? "err" : "ok", `Payroll run for ${done} site-month(s).${problems.length ? " Skipped: " + [...new Set(problems)].join(" ") : ""}`);
}

export async function periodStatusAction(periodId: number, action: "submit" | "approve" | "lock" | "reopen", fd: FormData) {
  const u = action === "reopen" ? await requireCompanyAdmin("payroll") : await requireWriter("payroll");
  const path = `/monthly/${periodId}`;
  let text = "";
  try {
    const db = getDb();
    await assertPeriodInSites(db, u.tenantId, periodId, u.siteIds);
    if (action === "submit") {
      await submitPayroll(db, u.tenantId, periodId, u.name);
      await tellApprovers(db, u.tenantId, `Payroll sent for approval by ${u.name}`, path);
      text = "Sent for approval. It is now in the Approvals list of your Division Manager or Super Admin.";
    } else if (action === "approve") {
      if (!canApprove(u.role)) throw new UserError("Your Division Manager or Super Admin approves the payroll.");
      const step = await approvePayrollStep(db, { id: u.id, tenantId: u.tenantId, role: u.role, siteIds: u.siteIds, features: u.features }, periodId, u.name);
      if (step === "final") await setPeriodStatus(db, u.tenantId, periodId, "approve", u.name);
      else await tellApprovers(db, u.tenantId, `Payroll approved by Division Manager ${u.name}: final approval needed`, path);
      text = step === "final" ? "Payroll approved (final)." : "Approved at division level. The Super Admin gives the final approval.";
    } else {
      if (action === "lock" && !isCompanyAdmin(u.role) && u.role !== "division") throw new UserError("Your Division Manager or Super Admin locks the month.");
      await setPeriodStatus(db, u.tenantId, periodId, action, u.name, String(fd.get("reason") ?? ""));
      text = action === "lock" ? "Month locked. No more changes until it is reopened." : "Month reopened. Upload attendance or run payroll again.";
    }
    await audit(u, action, "periods", periodId, String(fd.get("reason") ?? ""));
  } catch (e) {
    back(path, "err", msg(e));
  }
  revalidatePath(path);
  back(path, "ok", text);
}

/** Adds an earning or a deduction (a component from the master) to one worker's pay for this month; run payroll again to include it. */
export async function addComponentAction(periodId: number, fd: FormData) {
  const u = await requireWriter("payroll");
  const path = `/monthly/${periodId}`;
  try {
    const db = getDb();
    await assertPeriodInSites(db, u.tenantId, periodId, u.siteIds);
    const res = getResource("monthly-inputs")!;
    const raw = { periodId: String(periodId), placementId: String(fd.get("placementId") ?? ""), componentId: String(fd.get("componentId") ?? ""), amount: String(fd.get("amount") ?? ""), remarks: String(fd.get("remarks") ?? "") };
    const { values, errors } = parseValues(res, raw, await refsForSubmit(db, u.tenantId, res, raw, u.siteIds));
    if (errors.length) throw new UserError(errors.join(" "));
    const row = await saveRecord(db, u.tenantId, res, null, values, { siteIds: u.siteIds });
    await audit(u, "create", "monthly-inputs", row.id as number);
  } catch (e) {
    back(path, "err", msg(e));
  }
  revalidatePath(path);
  back(path, "ok", "Added. Run payroll again to include it.");
}
