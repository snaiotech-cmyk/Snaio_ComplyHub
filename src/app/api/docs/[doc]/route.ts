import JSZip from "jszip";
import { getCurrentUser, planDenied, roleDenied } from "@/lib/auth";
import { getDocDef } from "@/lib/docs";
import { featuresForDoc } from "@/lib/plans";
import { getDb } from "@/lib/db";
import { buildDocument, PACK_DOCS, type DocRequest } from "@/lib/registers/load";
import { safeFile } from "@/lib/registers/model";
import { renderPdf } from "@/lib/registers/render-pdf";
import { renderXlsx } from "@/lib/registers/render-xlsx";
import { logGenerated } from "@/lib/services/statutory";
import { markTaskForPeriods } from "@/lib/services/tasks";

export const dynamic = "force-dynamic";

const TYPES = { pdf: "application/pdf", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", zip: "application/zip" } as const;

function send(name: string, body: Uint8Array | Buffer, type: string) {
  return new Response(new Uint8Array(body), { headers: { "Content-Type": type, "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "no-store" } });
}

/**
 * GET /api/docs/<doc>?format=pdf|xlsx&periods=1,2   (or half=2026-2, fy=2026, year=2026, employee=, exit=, joining=)
 * GET /api/docs/pack?periods=1,2&format=pdf|xlsx     every month-wise register in one ZIP
 */
export async function GET(req: Request, { params }: { params: Promise<{ doc: string }> }) {
  const u = await getCurrentUser();
  if (!u?.tenantId) return new Response("Sign in first", { status: 401 });
  { const p = await params; const f = new URL(req.url).searchParams.get("format") === "xlsx" ? "xlsx" : "pdf"; const deny = planDenied(u, ...featuresForDoc(p.doc === "pack" ? "period" : getDocDef(p.doc)?.scope ?? "period", f)); if (deny) return deny; }
  { const deny = roleDenied(u, true); if (deny) return deny; }
  const { doc } = await params;
  const url = new URL(req.url);
  const q = Object.fromEntries(url.searchParams.entries());
  const format = q.format === "xlsx" ? "xlsx" : "pdf";
  const db = getDb();
  const base: Omit<DocRequest, "doc"> = { periods: q.periods, half: q.half, fy: q.fy, year: q.year, sites: q.sites, employee: q.employee, exit: q.exit, joining: q.joining, scopeSites: u.siteIds };

  if (doc === "pack") {
    const zip = new JSZip();
    let periodIds: number[] = [];
    for (const key of PACK_DOCS) {
      const r = await buildDocument(db, u.tenantId, { doc: key, ...base });
      if ("error" in r) { if (r.off) continue; return new Response(r.error, { status: 400 }); }
      periodIds = [...new Set([...periodIds, ...r.periodIds])];
      zip.file(`${r.model.fileName}.${format}`, format === "pdf" ? await renderPdf(r.model) : await renderXlsx(r.model));
    }
    if (!Object.keys(zip.files).length) return new Response("Every register is switched off for these sites (Statutory, step 1 Setup).", { status: 400 });
    await markTaskForPeriods(db, u.tenantId, periodIds, "registers", u.name);
    await logGenerated(db, { id: u.id, name: u.name, tenantId: u.tenantId }, { docKey: "pack", title: `All registers (${PACK_DOCS.length} documents)`, format: "zip", periodIds, query: { periods: q.periods, format } });
    const body = await zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
    return send(`${safeFile(`registers-${q.periods?.split(",").length ?? 0}-site-months`)}.zip`, body, TYPES.zip);
  }

  const r = await buildDocument(db, u.tenantId, { doc, ...base });
  if ("error" in r) return new Response(r.error, { status: r.error === "Unknown document." ? 404 : 400 });
  const body = format === "pdf" ? await renderPdf(r.model) : await renderXlsx(r.model);
  if (r.periodIds.length) await markTaskForPeriods(db, u.tenantId, r.periodIds, "registers", u.name);
  await logGenerated(db, { id: u.id, name: u.name, tenantId: u.tenantId }, {
    docKey: doc, title: r.model.title, formNo: r.model.sections[0]?.formNo, format, periodIds: r.periodIds, query: { ...base, scopeSites: undefined } as Record<string, string | undefined>,
    label: r.periodIds.length ? undefined : r.model.fileName.replace(`${doc}-`, ""),
  });
  return send(`${r.model.fileName}.${format}`, body, TYPES[format]);
}
