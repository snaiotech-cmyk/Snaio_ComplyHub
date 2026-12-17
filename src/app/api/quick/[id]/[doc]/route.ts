import JSZip from "jszip";
import { getCurrentUser, planDenied } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { safeFile } from "@/lib/registers/model";
import { renderPdf } from "@/lib/registers/render-pdf";
import { renderXlsx } from "@/lib/registers/render-xlsx";
import { toCsv } from "@/lib/services/records";
import { getDocDef } from "@/lib/docs";
import { buildQuickDocument, enabledQuickDocs, getBatch, logQuick, markBatchEvent, type QuickError } from "@/lib/services/quick";

export const dynamic = "force-dynamic";

const send = (name: string, body: Uint8Array | Buffer | string, type: string) =>
  new Response(typeof body === "string" ? body : new Uint8Array(body), { headers: { "Content-Type": type, "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "no-store" } });

/** GET /api/quick/<batch>/<doc>?format=pdf|xlsx, /api/quick/<batch>/pack?format=..., /api/quick/<batch>/errors */
export async function GET(req: Request, { params }: { params: Promise<{ id: string; doc: string }> }) {
  const u = await getCurrentUser();
  if (!u?.tenantId) return new Response("Sign in first", { status: 401 });
  { const deny = planDenied(u, "quick", ...(new URL(req.url).searchParams.get("format") === "xlsx" ? ["excel"] : [])); if (deny) return deny; }
  const { id, doc } = await params;
  const batchId = Number(id);
  const db = getDb();
  const b = Number.isInteger(batchId) ? await getBatch(db, u.tenantId, batchId) : null;
  if (!b) return new Response("Batch not found", { status: 404 });
  const format = new URL(req.url).searchParams.get("format") === "xlsx" ? "xlsx" : "pdf";
  const render = (m: Parameters<typeof renderPdf>[0]) => (format === "pdf" ? renderPdf(m) : renderXlsx(m));
  const type = format === "pdf" ? "application/pdf" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

  if (doc === "errors") {
    await markBatchEvent(db, u.tenantId, batchId, "review");
    return send(`quick-${batchId}-errors.csv`, toCsv(["Line", "Problem"], ((b.errors ?? []) as QuickError[]).map((e) => [e.line, e.message])), "text/csv; charset=utf-8");
  }
  if (doc === "pack") {
    const zip = new JSZip();
    const keys = await enabledQuickDocs(db, u.tenantId);
    for (const key of keys) {
      const r = await buildQuickDocument(db, u.tenantId, batchId, key);
      if ("error" in r) return new Response(r.error, { status: 400 });
      zip.file(`${r.model.fileName}.${format}`, await render(r.model));
    }
    await markBatchEvent(db, u.tenantId, batchId, "pack");
    await logQuick(db, { id: u.id, name: u.name, tenantId: u.tenantId }, batchId, "pack", `All registers (${keys.length} documents)`, "zip");
    await markBatchEvent(db, u.tenantId, batchId, "documents");
    return send(`${safeFile(`quick-${b.name}`)}.zip`, await zip.generateAsync({ type: "uint8array", compression: "DEFLATE" }), "application/zip");
  }
  const r = await buildQuickDocument(db, u.tenantId, batchId, doc);
  if ("error" in r) return new Response(r.error, { status: r.error === "Unknown document." ? 404 : 400 });
  await markBatchEvent(db, u.tenantId, batchId, "documents");
  await logQuick(db, { id: u.id, name: u.name, tenantId: u.tenantId }, batchId, doc, getDocDef(doc)?.name ?? doc, format);
  return send(`${r.model.fileName}.${format}`, await render(r.model), type);
}
