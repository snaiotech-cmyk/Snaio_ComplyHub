import Link from "next/link";
import { notFound } from "next/navigation";
import { DocView } from "@/components/doc-view";
import { PrintButton } from "@/components/print-button";
import { one, type SP } from "@/components/ui";
import { hasFeature, requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { getDocDef } from "@/lib/docs";
import { qs } from "@/lib/format";
import { featuresForDoc } from "@/lib/plans";
import { buildDocument } from "@/lib/registers/load";
import { markTaskForPeriods } from "@/lib/services/tasks";

export default async function PrintDoc({ params, searchParams }: { params: Promise<{ doc: string }>; searchParams: SP }) {
  const { doc } = await params;
  const sp = await searchParams;
  const def = getDocDef(doc);
  if (!def) notFound();
  const u = await requireUser(featuresForDoc(def.scope, "pdf")[0]);
  const db = getDb();
  const q = {
    periods: one(sp.periods), half: one(sp.half), fy: one(sp.fy), year: one(sp.year), sites: one(sp.sites),
    employee: one(sp.employee), exit: one(sp.exit), joining: one(sp.joining),
  };
  const r = await buildDocument(db, u.tenantId, { doc, ...q, scopeSites: u.siteIds });
  const backHref = def.scope === "period" ? `/reports${qs({ periods: q.periods })}` : def.scope === "joining" ? "/joining" : def.scope === "exit" ? "/exits" : "/reports";
  const dl = (format: string) => `/api/docs/${doc}${qs({ ...q, format })}`;
  const bar = (
    <div className="no-print btnrow" style={{ marginBottom: 12 }}>
      <PrintButton />
      {"error" in r ? null : <><a className="btn secondary" href={dl("pdf")}>Download PDF</a>{hasFeature(u, "excel") ? <a className="btn secondary" href={dl("xlsx")}>Download Excel</a> : null}</>}
      <Link className="btn secondary" href={backHref}>Back</Link>
    </div>
  );
  if ("error" in r) return <div className="card">{bar}{r.error}</div>;
  if (r.periodIds.length) await markTaskForPeriods(db, u.tenantId, r.periodIds, "registers", u.name);
  return (
    <div className="doc">
      {bar}
      <DocView doc={r.model} unverified={r.unverified} />
    </div>
  );
}
