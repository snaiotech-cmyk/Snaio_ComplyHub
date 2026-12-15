import { notFound } from "next/navigation";
import { RecordForm } from "@/components/record-form";
import { one, PageHead, type SP } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { featureForResource } from "@/lib/plans";
import { getResource } from "@/lib/resources";
import { loadRefsFor } from "@/lib/services/records";
import { saveRecordAction } from "../../actions";

export default async function NewRecord({ params, searchParams }: { params: Promise<{ resource: string }>; searchParams: SP }) {
  const { resource } = await params;
  const sp = await searchParams;
  const res = getResource(resource);
  if (!res) notFound();
  const u = await requireUser(featureForResource(res.key));
  const values: Record<string, string> = {};
  for (const [k, v] of Object.entries(sp)) if (k.startsWith("f_")) values[k.slice(2)] = one(v);
  const refs = await loadRefsFor(getDb(), u.tenantId, res, [values], u.siteIds);
  return (
    <>
      <PageHead title={`Add ${res.singular.toLowerCase()}`} sub={res.help} />
      <div className="card">
        <RecordForm fields={res.fields} values={values} refs={refs} action={saveRecordAction.bind(null, res.key, null)} returnTo={one(sp._return) || undefined} />
      </div>
    </>
  );
}
