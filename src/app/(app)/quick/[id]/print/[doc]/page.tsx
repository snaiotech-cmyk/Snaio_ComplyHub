import Link from "next/link";
import { notFound } from "next/navigation";
import { DocView } from "@/components/doc-view";
import { PrintButton } from "@/components/print-button";
import { hasFeature, requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { getDocDef } from "@/lib/docs";
import { buildQuickDocument, logQuick, markBatchEvent } from "@/lib/services/quick";

export default async function QuickPrint({ params }: { params: Promise<{ id: string; doc: string }> }) {
  const { id, doc } = await params;
  if (!/^\d+$/.test(id)) notFound();
  const u = await requireUser("quick");
  const db = getDb();
  const r = await buildQuickDocument(db, u.tenantId, Number(id), doc);
  const bar = (
    <div className="no-print btnrow" style={{ marginBottom: 12 }}>
      <PrintButton />
      {"error" in r ? null : <><a className="btn secondary" href={`/api/quick/${id}/${doc}?format=pdf`}>Download PDF</a>{hasFeature(u, "excel") ? <a className="btn secondary" href={`/api/quick/${id}/${doc}?format=xlsx`}>Download Excel</a> : null}</>}
      <Link className="btn secondary" href={`/quick/${id}`}>Back</Link>
    </div>
  );
  if ("error" in r) return <div className="card">{bar}{r.error}</div>;
  await markBatchEvent(db, u.tenantId, Number(id), "documents");
  await logQuick(db, u, Number(id), doc, getDocDef(doc)?.name ?? doc, "view");
  return <div className="doc">{bar}<DocView doc={r.model} unverified={r.unverified} /></div>;
}
