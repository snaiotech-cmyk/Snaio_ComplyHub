"use server";
import { redirect } from "next/navigation";
import { audit, requireWriter } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { importFigures, importSalaries } from "@/lib/services/payroll-import";

const enc = encodeURIComponent;

/** Standard: upload the month's payroll figures for a site. Errors come back line by line; nothing is saved then. */
export async function uploadFiguresAction(fd: FormData) {
  let to: string;
  const ym = String(fd.get("month") ?? "");
  try {
    const u = await requireWriter("payroll-import");
    const file = fd.get("file");
    const siteId = Number(fd.get("siteId"));
    if (!/^\d{4}-\d{2}$/.test(ym)) throw new Error("Pick the wage month.");
    if (!(file instanceof File) || file.size === 0) throw new Error("Choose the filled-in sheet (Excel or CSV).");
    if (u.siteIds && !u.siteIds.includes(siteId)) throw new Error("Pick one of your sites.");
    const r = await importFigures(getDb(), u.tenantId, { siteId, year: Number(ym.slice(0, 4)), month: Number(ym.slice(5)), fileName: file.name, bytes: new Uint8Array(await file.arrayBuffer()) });
    if (r.errors.length) {
      to = `/payroll-upload?m=${ym}&err=${enc(`Nothing was saved. Fix these lines and upload again:\n${r.errors.slice(0, 15).map((e) => `${e.line ? `Line ${e.line}: ` : ""}${e.message}`).join("\n")}${r.errors.length > 15 ? `\n…and ${r.errors.length - 15} more` : ""}`)}`;
    } else {
      await audit(u, "payroll-figures", "periods", r.periodId);
      to = `/payroll-upload?m=${ym}&ok=${enc(`${r.saved} ${r.saved === 1 ? "employee" : "employees"} saved for ${ym}. Gross Rs ${r.gross?.toLocaleString("en-IN")}, net Rs ${r.net?.toLocaleString("en-IN")}. Your documents are ready under Statutory.`)}`;
    }
  } catch (e) {
    to = `/payroll-upload?m=${ym}&err=${enc((e as Error).message)}`;
  }
  redirect(to);
}

/** Standard: salaries of every employee from the salary sheet (kept with the employee master). */
export async function uploadSalariesAction(fd: FormData) {
  let to: string;
  try {
    const u = await requireWriter("payroll");
    const file = fd.get("file");
    const siteId = Number(fd.get("siteId"));
    if (!(file instanceof File) || file.size === 0) throw new Error("Choose the filled salary sheet.");
    const r = await importSalaries(getDb(), u.tenantId, siteId, file.name, new Uint8Array(await file.arrayBuffer()));
    if (r.errors.length) to = `/payroll-upload?err=${enc(`Nothing was saved. Fix these lines:\n${r.errors.slice(0, 15).map((e) => `Line ${e.line}: ${e.message}`).join("\n")}`)}`;
    else {
      await audit(u, "salaries-upload", "placements", undefined, `${r.saved} salaries`);
      to = `/payroll-upload?ok=${enc(`Salaries saved for ${r.saved} ${r.saved === 1 ? "employee" : "employees"}. Next: the month's attendance.`)}`;
    }
  } catch (e) {
    to = `/payroll-upload?err=${enc((e as Error).message)}`;
  }
  redirect(to);
}
