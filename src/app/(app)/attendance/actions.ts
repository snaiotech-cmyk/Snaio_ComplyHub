"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { audit, hasFeature, requireWriter } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { saveDay } from "@/lib/services/daily";

const back = (q: string, kind: "ok" | "err", msg: string) => redirect(`/attendance?${q}&${kind}=${encodeURIComponent(msg)}`);

/** Saves the marks of one day for one site. Field names: code_<placementId>, ot_<placementId>. */
export async function saveDayAction(fd: FormData) {
  const u = await requireWriter("payroll");
  const siteId = Number(fd.get("site"));
  const day = String(fd.get("day") ?? "");
  const q = `site=${siteId}&day=${day}`;
  if (!hasFeature(u, "daily-attendance")) back(q, "err", "Daily attendance is not in your plan. Upload the month's file instead.");
  const allPresent = fd.get("allPresent") === "1";
  const marks: { placementId: number; code: string; otHours: number }[] = [];
  for (const [k, v] of fd.entries()) {
    const m = /^code_(\d+)$/.exec(k);
    if (!m) continue;
    const code = allPresent && !String(v) ? "P" : String(v);
    marks.push({ placementId: Number(m[1]), code, otHours: Number(fd.get(`ot_${m[1]}`)) || 0 });
  }
  let text = "";
  try {
    const r = await saveDay(getDb(), u.tenantId, u.id, siteId, day, marks, u.allowedSiteIds);
    await audit(u, "daily-attendance", "sites", siteId, `${day}: ${r.saved} marked, ${r.cleared} cleared`);
    text = `Saved ${r.saved} worker(s) for ${day}.${r.cleared ? ` Cleared ${r.cleared}.` : ""}`;
  } catch (e) {
    back(q, "err", e instanceof Error ? e.message : String(e));
  }
  revalidatePath("/attendance");
  back(q, "ok", text);
}
