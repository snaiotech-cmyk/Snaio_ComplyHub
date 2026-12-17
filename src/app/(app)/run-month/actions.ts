"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { audit, requireWriter } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { runMonth } from "@/lib/services/daily";

/** One button at month end: add up daily attendance and run payroll for every site the user works on. */
export async function runMonthAction(fd: FormData) {
  const u = await requireWriter("payroll");
  const ym = String(fd.get("ym") ?? "");
  const m = /^(\d{4})-(\d{2})$/.exec(ym);
  if (!m) redirect(`/run-month?err=${encodeURIComponent("Pick a month.")}`);
  const res = await runMonth(getDb(), u.tenantId, Number(m![1]), Number(m![2]), u.allowedSiteIds);
  await audit(u, "run-month", "periods", undefined, `${ym}: ${res.filter((r) => r.ok).length} ok, ${res.filter((r) => !r.ok).length} problems`);
  revalidatePath("/run-month");
  const ok = res.filter((r) => r.ok).map((r) => `${r.siteName}: ${r.message}`).join("\n");
  const err = res.filter((r) => !r.ok).map((r) => `${r.siteName}: ${r.message}`).join("\n");
  redirect(`/run-month?ym=${ym}${ok ? `&ok=${encodeURIComponent(ok)}` : ""}${err ? `&err=${encodeURIComponent(err)}` : ""}`);
}
