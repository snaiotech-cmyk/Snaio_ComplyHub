import Link from "next/link";
import { notFound } from "next/navigation";
import { RecordForm } from "@/components/record-form";
import { WageGrid } from "@/components/wage-grid";
import { Flash, one, PageHead, type SP } from "@/components/ui";
import { getDb } from "@/lib/db";
import { getResource } from "@/lib/resources";
import { CENTRAL_TABLES, ensurePlatform } from "@/lib/services/central";
import { SKILLS, STATES, ZONES } from "@/lib/seeds";
import { getRecord, loadRefs } from "@/lib/services/records";
import { gridValues, wageGroupOf } from "@/lib/services/wage-grid";
import { deleteCentralAction, saveCentralAction, saveCentralWagesAction } from "../../actions";

/** Add (id = "new") or edit a central master row. */
export default async function CentralRecord({ params, searchParams }: { params: Promise<{ resource: string; id: string }>; searchParams: SP }) {
  const { resource, id } = await params;
  const sp = await searchParams;
  const res = CENTRAL_TABLES.some((t) => t.key === resource) ? getResource(resource) : undefined;
  if (!res || (id !== "new" && !/^\d+$/.test(id))) notFound();
  const db = getDb();
  const platformId = await ensurePlatform(db);
  const row = id === "new" ? null : await getRecord(db, platformId, res, Number(id));
  if (id !== "new" && !row) notFound();
  const refs = await loadRefs(db, platformId, res);
  const fields = res.fields.filter((f) => f.name !== "centralId" && f.name !== "overridden");
  const values = row ? Object.fromEntries(Object.entries(row).map(([k, v]) => [k, v instanceof Date ? v.toISOString() : v])) as Record<string, string | number | boolean | null> : {};
  return (
    <>
      <PageHead title={`${row ? "Edit" : "Add"} central ${res.singular.toLowerCase()}`} actions={<Link className="btn secondary" href={`/admin/masters/${res.key}`}>Back to list</Link>} />
      <Flash ok={one(sp.ok)} err={one(sp.err)} />
      <div className="card">
        {res.key === "minimum-wages" ? <WageGrid skills={SKILLS} states={STATES} zones={ZONES} schedules={(refs.schedules ?? []).map((o) => o.code)} action={saveCentralWagesAction}
          values={row ? gridValues(await wageGroupOf(db, platformId, row.id as number)) : null} />
        : <RecordForm fields={fields} values={values} refs={refs} action={saveCentralAction.bind(null, res.key, row ? (row.id as number) : null)} />}
      </div>
      {row && res.key !== "minimum-wages" ? (
        <form action={deleteCentralAction.bind(null, res.key, row.id as number)}>
          <button className="btn danger small">Delete this central row</button>
          <span className="small muted"> On publish, company copies that were not changed become inactive.</span>
        </form>
      ) : null}
    </>
  );
}
