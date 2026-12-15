import Link from "next/link";
import { notFound } from "next/navigation";
import { RecordForm } from "@/components/record-form";
import { Flash, one, PageHead, type SP } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { featureForResource } from "@/lib/plans";
import { getResource } from "@/lib/resources";
import { getRecord, loadRefsFor } from "@/lib/services/records";
import { deleteRecordAction, saveRecordAction } from "../../actions";

export default async function EditRecord({ params, searchParams }: { params: Promise<{ resource: string; id: string }>; searchParams: SP }) {
  const { resource, id } = await params;
  const sp = await searchParams;
  const res = getResource(resource);
  if (!res || !/^\d+$/.test(id)) notFound();
  const u = await requireUser(featureForResource(res.key));
  const db = getDb();
  const row = await getRecord(db, u.tenantId, res, Number(id), u.siteIds);
  if (!row) notFound();
  const refs = await loadRefsFor(db, u.tenantId, res, [row], u.siteIds);
  const canWrite = u.role !== "viewer" && u.licence.canWrite;
  const values = Object.fromEntries(Object.entries(row).map(([k, v]) => [k, v instanceof Date ? v.toISOString() : v])) as Record<string, string | number | boolean | null>;
  return (
    <>
      <PageHead
        title={`${res.singular}${row[res.labelField] && res.labelField !== "id" ? `: ${row[res.labelField]}` : ""}`}
        actions={<Link className="btn secondary" href={`/r/${res.key}`}>Back to list</Link>}
      />
      <Flash ok={one(sp.ok)} err={one(sp.err)} />
      {res.key === "salary-templates" ? (
        <div className="alert info">Add allowances to this template under <Link href={`/r/template-components?f_templateId=${row.id}`}>template component lines</Link>.</div>
      ) : null}
      {res.key === "employees" ? (
        <div className="alert info">
          <Link href={`/r/placements?f_employeeId=${row.id}`}>Placements</Link> · <Link href={`/r/leave-balances?f_employeeId=${row.id}`}>Leave balances</Link> · <Link href={`/reports/print/employment-card?employee=${row.id}`}>Employment card (Form XIV)</Link>
        </div>
      ) : null}
      <div className="card">
        <RecordForm fields={res.fields} values={values} refs={refs} readOnly={!canWrite} action={saveRecordAction.bind(null, res.key, row.id)} />
      </div>
      {canWrite && res.deletable !== false ? (
        <form action={deleteRecordAction.bind(null, res.key, row.id)} className="no-print">
          <button className="btn danger small">Delete this {res.singular.toLowerCase()}</button>
          <span className="small muted"> Records already used in payroll cannot be deleted; mark them inactive instead.</span>
        </form>
      ) : null}
    </>
  );
}
