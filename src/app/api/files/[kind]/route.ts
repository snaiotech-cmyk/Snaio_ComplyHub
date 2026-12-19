import { FILES } from "@/lib/docs";
import { logGenerated } from "@/lib/services/statutory";
import { getCurrentUser, planDenied, roleDenied } from "@/lib/auth";
import { getDb } from "@/lib/db";
import type { Cell, DocColumn, DocModel } from "@/lib/registers/model";
import { plainXlsx, renderXlsx } from "@/lib/registers/render-xlsx";
import { bankFile, ecrFile, ESI_HEADERS, ESI_REASONS, esiFile, payrollRows, periodLabel } from "@/lib/services/outputs";
import { fillBankTemplate } from "@/lib/services/bank-templates";
import { UserError } from "@/lib/services/monthly";
import { loadLetterhead, type Letterhead } from "@/lib/services/snapshot";
import { markTaskForPeriods } from "@/lib/services/tasks";
import { toCsv } from "@/lib/services/records";
import { selectedPeriods } from "@/lib/services/selection";

function file(name: string, body: string, type = "text/csv; charset=utf-8") {
  return new Response(body, { headers: { "Content-Type": type, "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "no-store" } });
}
const xlsx = (name: string, body: Buffer) => new Response(new Uint8Array(body), { headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "no-store" } });

/** A report with the company letterhead and logo (portal upload files stay plain). */
function reportDoc(key: string, title: string, fileName: string, letterhead: Letterhead, sel: Awaited<ReturnType<typeof selectedPeriods>>, columns: DocColumn[], rows: Cell[][]): DocModel {
  const months = [...new Set(sel.map((x) => periodLabel(x.p.year, x.p.month)))].join(", ");
  const siteList = [...new Set(sel.map((x) => `${x.s.siteCode} ${x.s.siteName}`))].join(", ");
  return {
    key, title, fileName, orientation: "landscape", letterhead,
    sections: [{ title, meta: [["Month", months], ["Sites", siteList]], table: { columns, rows } }],
  };
}


export async function GET(req: Request, { params }: { params: Promise<{ kind: string }> }) {
  const u = await getCurrentUser();
  if (!u?.tenantId) return new Response("Sign in first", { status: 401 });
  { const deny = planDenied(u, "statutory-files") ?? roleDenied(u, true); if (deny) return deny; }
  const { kind } = await params;
  const url = new URL(req.url);
  const db = getDb();
  const sel = await selectedPeriods(db, u.tenantId, url.searchParams.get("periods") ?? "", u.siteIds);
  if (!sel.length) return new Response("Choose months first", { status: 400 });
  const ids = sel.map((x) => x.p.id);
  const tag = sel.length === 1 ? `${sel[0].s.siteCode}-${sel[0].p.year}-${String(sel[0].p.month).padStart(2, "0")}` : `${sel[0].p.year}-${String(sel[0].p.month).padStart(2, "0")}-${sel.length}sites`;
  const problemsOnly = url.searchParams.get("problems") === "1";
  const fileDef = FILES.find((f) => f.key === kind);
  if (fileDef && !problemsOnly) {
    const fmt = url.searchParams.get("format") === "csv" ? "csv" : "file";
    await logGenerated(db, { id: u.id, name: u.name, tenantId: u.tenantId }, { docKey: `file-${kind}`, title: fileDef.name, format: fmt, periodIds: ids, query: { periods: url.searchParams.get("periods") ?? undefined, format: url.searchParams.get("format") ?? undefined } });
  }

  const template = Number(url.searchParams.get("template")) || null;
  if (kind === "bank" && template && !problemsOnly) {
    let r;
    try { r = await fillBankTemplate(db, u.tenantId, template, ids); } catch (e) { if (e instanceof UserError) return new Response(e.message, { status: 400 }); throw e; }
    await markTaskForPeriods(db, u.tenantId, ids, "bank-file", u.name);
    return xlsx(`${r.bankName.replace(/[^A-Za-z0-9]+/g, "-")}-salary-${tag}.xlsx`, r.body);
  }
  if (kind === "bank" || kind === "ecr" || kind === "esi") {
    const r = kind === "bank" ? await bankFile(db, u.tenantId, ids, Number(url.searchParams.get("layout")) || null)
      : kind === "ecr" ? await ecrFile(db, u.tenantId, ids) : await esiFile(db, u.tenantId, ids);
    if (problemsOnly) return file(`${kind}-left-out-${tag}.csv`, toCsv(["Employee ID", "Name", "Reason"], r.missing.map((m) => [m.code, m.name, m.reason])));
    await markTaskForPeriods(db, u.tenantId, ids, kind === "bank" ? "bank-file" : kind === "ecr" ? "pf-ecr" : "esi-file", u.name);
    if (kind === "esi" && url.searchParams.get("format") !== "csv" && "rows" in r) {
      // every column is text, as the portal asks; the second sheet explains the codes
      const body = await plainXlsx([{ name: "Sheet1", headers: ESI_HEADERS, rows: r.rows as (string | number)[][], textCols: [0, 1, 2, 3, 4, 5] },
        { name: "Instructions & Reason Codes", headers: ["Reason", "Code", "Note"], rows: ESI_REASONS.map(([c, t]) => [t, c, [2, 3, 4, 5, 6, 10].includes(c) ? "Give the last working day (DD/MM/YYYY)" : "Leave the last working day blank"]) }]);
      return new Response(new Uint8Array(body), { headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="esi-${tag}.xlsx"`, "Cache-Control": "no-store" } });
    }
    const ext = kind === "ecr" ? "txt" : "csv";
    return file(`${kind}-${tag}.${ext}`, r.text, kind === "ecr" ? "text/plain; charset=utf-8" : undefined);
  }
  const csv = url.searchParams.get("format") === "csv";
  if (kind === "payroll") {
    const rows = await payrollRows(db, u.tenantId, ids);
    const head = ["Month", "Site", "State", "Employee ID", "Name", "Designation", "UAN", "ESI No", "Paid days", "OT hours", "Contract gross", "Basic", "DA", "HRA", "Conveyance", "Special",
      "OT wages", "Other earnings", "Gross", "PF wages", "ESI wages", "EPF employee", "ESI employee", "PT", "LWF employee", "TDS", "Advance", "Fine", "Other deductions",
      "Total deductions", "Net pay", "EPF employer", "ESI employer", "LWF employer", "CTC", "Components", "Tax regime", "Warnings"];
    const body = rows.map(({ r, e, p, s, per }) => [
      `${per.year}-${String(per.month).padStart(2, "0")}`, s.siteCode, s.stateName, e.employeeCode, e.name, p.designation, e.uan, e.esiNo, r.paidDays, r.otHours, r.contractGross,
      r.basic, r.da, r.hra, r.conveyance, r.special, r.otWages, r.otherEarnings, r.gross, r.pfWages, r.esiWages, r.epfEmployee, r.esiEmployee, r.pt, r.lwfEmployee, r.tds,
      r.advanceDeduction, r.fineDeduction, r.otherDeductions, r.totalDeductions, r.netPay, r.epfEmployer, r.esiEmployer, r.lwfEmployer, r.ctc, r.componentBreakup, r.taxRegime, r.warnings,
    ]);
    if (csv) return file(`payroll-${tag}.csv`, toCsv(head, body));
    // text columns: month .. ESI No, components, regime, warnings
    const numeric = (i: number) => i >= 8 && i <= 34;
    return xlsx(`payroll-${tag}.xlsx`, await renderXlsx(reportDoc("payroll", "Payroll export", `payroll-${tag}`, await loadLetterhead(db, u.tenantId), sel,
      head.map((label, i) => ({ label, num: numeric(i) })), body)));
  }
  if (kind === "pt") {
    const rows = await payrollRows(db, u.tenantId, ids);
    const m = new Map<string, { n: number; amt: number }>();
    for (const { r, s, per } of rows) {
      if (r.pt <= 0) continue;
      const k = `${per.year}-${String(per.month).padStart(2, "0")}|${s.stateName}|${s.ptLocalBody ?? ""}|${r.pt}`;
      const v = m.get(k) ?? { n: 0, amt: 0 };
      v.n++; v.amt += r.pt;
      m.set(k, v);
    }
    const head = ["Month", "State", "Local body", "PT per worker", "Workers", "Total PT"];
    const body = [...m.entries()].map(([k, v]) => { const [mon, st, lb, per] = k.split("|"); return [mon, st, lb, Number(per), v.n, v.amt]; });
    if (csv) return file(`pt-summary-${tag}.csv`, toCsv(head, body));
    return xlsx(`pt-summary-${tag}.xlsx`, await renderXlsx(reportDoc("pt-summary", "Professional tax summary", `pt-summary-${tag}`, await loadLetterhead(db, u.tenantId), sel,
      head.map((label, i) => ({ label, num: i >= 3, dp: i === 4 ? 0 : undefined })), body)));
  }
  return new Response("Unknown file", { status: 404 });
}
