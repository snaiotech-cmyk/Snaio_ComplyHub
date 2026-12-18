import Link from "next/link";
import { notFound } from "next/navigation";
import { TemplateBuilder } from "@/components/template-builder";
import { DEFAULT_STRUCTURE } from "@/lib/payroll/ctc";
import { rulesToday, templateChoices } from "@/lib/services/salary";
import { RecordForm } from "@/components/record-form";
import { WageGrid } from "@/components/wage-grid";
import { one, PageHead, type SP } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { featureForResource } from "@/lib/plans";
import { getResource } from "@/lib/resources";
import { SKILLS, STATES, ZONES } from "@/lib/seeds";
import { loadRefsFor } from "@/lib/services/records";
import { saveRecordAction, saveTemplateAction, saveWageGridAction } from "../../actions";

export default async function NewRecord({ params, searchParams }: { params: Promise<{ resource: string }>; searchParams: SP }) {
  const { resource } = await params;
  const sp = await searchParams;
  const res = getResource(resource);
  if (!res) notFound();
  const u = await requireUser(featureForResource(res.key));
  const values: Record<string, string> = {};
  for (const [k, v] of Object.entries(sp)) if (k.startsWith("f_")) values[k.slice(2)] = one(v);
  if (res.key === "salary-templates" && one(sp.mode) !== "wage") {
    const db = getDb();
    return (
      <>
        <PageHead title="Add salary template" sub="Start from the CTC: switch on the components this salary has and say how each one is worked out."
          actions={<Link className="btn secondary" href="/r/salary-templates/new?mode=wage">Follow the minimum wage instead</Link>} />
        <TemplateBuilder action={saveTemplateAction.bind(null, null)} name="" designation="" structure={DEFAULT_STRUCTURE} lines={[]} active components={await templateChoices(db, u.tenantId)} rules={await rulesToday(db, u.tenantId)} />
      </>
    );
  }
  const refs = await loadRefsFor(getDb(), u.tenantId, res, [values], u.siteIds);
  return (
    <>
      <PageHead title={`Add ${res.singular.toLowerCase()}`} sub={res.help} />
      <div className="card">
        {res.key === "minimum-wages" ? <WageGrid skills={SKILLS} states={STATES} zones={ZONES} schedules={(refs.schedules ?? []).map((o) => o.code)} action={saveWageGridAction}
          values={null} />
        : <RecordForm fields={res.fields} values={values} refs={refs} action={saveRecordAction.bind(null, res.key, null)} returnTo={one(sp._return) || undefined} />}
      </div>
    </>
  );
}
