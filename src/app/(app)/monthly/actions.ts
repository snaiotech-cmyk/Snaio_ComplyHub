"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { audit, requireCompanyAdmin, requireWriter } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { canApprove } from "@/lib/roles";
import { assertPeriodInSites, importAttendance, openMonth, runPayroll, setPeriodStatus, UserError } from "@/lib/services/monthly";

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

export async function periodStatusAction(periodId: number, action: "approve" | "lock" | "reopen", fd: FormData) {
  const u = action === "reopen" ? await requireCompanyAdmin("payroll") : await requireWriter("payroll");
  const path = `/monthly/${periodId}`;
  try {
    if (action !== "reopen" && !canApprove(u.role)) throw new UserError("Your admin or division manager approves and locks the month.");
    await assertPeriodInSites(getDb(), u.tenantId, periodId, u.siteIds);
    await setPeriodStatus(getDb(), u.tenantId, periodId, action, u.name, String(fd.get("reason") ?? ""));
    await audit(u, action, "periods", periodId, String(fd.get("reason") ?? ""));
  } catch (e) {
    back(path, "err", msg(e));
  }
  revalidatePath(path);
  back(path, "ok", action === "approve" ? "Payroll approved." : action === "lock" ? "Month locked. No more changes until it is reopened." : "Month reopened. Upload attendance or run payroll again.");
}
