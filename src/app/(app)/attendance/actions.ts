"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { audit, hasFeature, requireWriter } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { importRange } from "@/lib/services/attendance-range";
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

/** Uploads the filled attendance sheet of a period (day, week, half-month or month) for one site. */
export async function uploadRangeAction(fd: FormData) {
  const u = await requireWriter("daily-attendance");
  const siteId = Number(fd.get("site"));
  const q = `site=${siteId}`;
  const file = fd.get("file");
  let kind: "ok" | "err" = "err";
  let text = "Choose the filled attendance sheet.";
  if (file instanceof File && file.size > 0) {
    try {
      const r = await importRange(getDb(), u.tenantId, u.id, siteId, file.name, new Uint8Array(await file.arrayBuffer()), u.allowedSiteIds);
      if (r.errors.length) {
        text = `Nothing was saved. Fix these and upload again:\n${r.errors.slice(0, 12).join("\n")}${r.errors.length > 12 ? `\n…and ${r.errors.length - 12} more` : ""}`;
      } else {
        await audit(u, "attendance-upload", "sites", siteId, `${r.days} days, ${r.saved} marks`);
        kind = "ok";
        text = `Saved ${r.saved} marks over ${r.days} day(s).`;
      }
    } catch (e) {
      text = e instanceof Error ? e.message : String(e);
    }
  }
  revalidatePath("/attendance");
  back(q, kind, text);
}
