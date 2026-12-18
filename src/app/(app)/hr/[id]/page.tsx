import Link from "next/link";
import { and, eq, inArray } from "drizzle-orm";
import { notFound } from "next/navigation";
import { RecordForm } from "@/components/record-form";
import { Badge, Flash, one, PageHead, type SP } from "@/components/ui";
import { Icon } from "@/components/icons";
import { EmployeeFiles } from "@/components/employee-files";
import { LetterLinks } from "@/components/letter-links";
import { requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { departments, sites } from "@/lib/db/schema";
import { dmy, inr } from "@/lib/format";
import type { FieldDef } from "@/lib/resources";
import { getResource } from "@/lib/resources";
import { JOINING_CHECKLIST, joiningFields } from "@/lib/services/joining";
import { listFiles } from "@/lib/services/employee-files";
import { listTemplates } from "@/lib/services/letters";
import { getCandidate, OFFER_PARTS, offerTotal } from "@/lib/services/lifecycle";
import { loadRefsFor } from "@/lib/services/records";
import { EmploymentFormLink } from "@/components/employment-form-link";
import { convertAction, employmentFormAction, offerAction, onboardingAction, saveRecruitmentAction } from "../actions";

export const metadata = { title: "Candidate" };

const DECLARATIONS: FieldDef[] = [
  ...JOINING_CHECKLIST.map((x, i): FieldDef => ({ name: `chk_${x.key}`, label: `${x.label}${x.required ? "" : " (optional)"}`, type: "checkbox", ...(i === 0 ? { section: "Documents collected" } : {}) })),
  { name: "chk_policies", label: "Company policies shared and accepted", type: "checkbox", section: "Declarations" },
  { name: "chk_nda", label: "Non-disclosure agreement (NDA) signed", type: "checkbox" },
];

export default async function CandidatePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  const { id } = await params;
  const sp = await searchParams;
  if (!/^\d+$/.test(id)) notFound();
  const u = await requireUser("joining");
  const db = getDb();
  let c;
  try { c = await getCandidate(db, u.tenantId, Number(id), u.siteIds); } catch { notFound(); }
  const canWrite = u.licence.canWrite;
  const steps = ["Recruitment", "Onboarding", "Converted"];
  const at = steps.indexOf(c.stage);
  const head = (
    <>
      <PageHead title={c.name} sub={`${c.position ?? "Position not set"} · ${c.stage === "Converted" ? "now an employee" : c.stage}`}
        actions={<Link className="btn secondary small" href={`/hr?stage=${c.stage}`}>Back to the list</Link>} />
      <Flash ok={one(sp.ok)} err={one(sp.err)} />
      <div className="flow-steps">
        {["Recruitment", "Onboarding", "Employee"].map((s, i) => (
          <div key={s} className={`flow-step${i === at ? " on" : ""}`} style={i < at ? { opacity: 0.6 } : undefined}>
            <span className="flow-num">{i < at ? <Icon name="check" size={15} /> : i + 1}</span><span><b>{s}</b><small>{i < at ? "done" : i === at ? "now" : "next"}</small></span>
          </div>
        ))}
      </div>
    </>
  );

  if (c.stage === "Recruitment" || c.stage === "Dropped") {
    const [siteList, depts] = await Promise.all([
      db.select({ id: sites.id, name: sites.siteName, code: sites.siteCode }).from(sites).where(and(eq(sites.tenantId, u.tenantId), u.siteIds ? inArray(sites.id, u.siteIds.length ? u.siteIds : [-1]) : undefined)).orderBy(sites.siteCode),
      db.select({ id: departments.id, name: departments.name }).from(departments).where(eq(departments.tenantId, u.tenantId)).orderBy(departments.name),
    ]);
    const editable = canWrite && c.stage === "Recruitment";
    return (
      <>
        {head}
        <div className="grid g2">
          <div className="card">
            <h3>Candidate and offer</h3>
            <form action={saveRecruitmentAction.bind(null, c.id)}>
              <fieldset disabled={!editable} style={{ border: 0, padding: 0, margin: 0 }}>
                <div className="fields">
                  <div className="field"><label>Name</label><input type="text" name="name" defaultValue={c.name} required /></div>
                  <div className="field"><label>Email</label><input type="email" name="email" defaultValue={c.email ?? ""} /></div>
                  <div className="field"><label>Mobile</label><input type="text" name="contactNo" defaultValue={c.contactNo ?? ""} /></div>
                  <div className="field"><label>Source</label><input type="text" name="source" defaultValue={c.source ?? ""} /></div>
                  <div className="field"><label>Position</label><input type="text" name="position" defaultValue={c.position ?? ""} required /></div>
                  <div className="field"><label>Department</label><select name="departmentId" defaultValue={c.departmentId ?? ""}><option value="">(none)</option>{depts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></div>
                  <div className="field"><label>Site</label><select name="siteId" defaultValue={c.siteId ?? ""}><option value="">(pick later)</option>{siteList.map((s) => <option key={s.id} value={s.id}>{s.code} · {s.name}</option>)}</select></div>
                  <div className="field"><label>Expected joining</label><input type="date" name="expectedJoining" defaultValue={c.expectedJoining ?? ""} /></div>
                  <div className="section-title">Offered monthly pay</div>
                  {OFFER_PARTS.map((p) => <div className="field" key={p.key}><label>{p.label}</label><input type="number" min={0} name={`offer_${p.key}`} defaultValue={c.offer[p.key] ?? ""} /></div>)}
                  <div className="field" style={{ gridColumn: "1 / -1" }}><label>Notes</label><textarea name="notes" defaultValue={c.notes ?? ""} /></div>
                </div>
                {editable ? <div className="btnrow"><button className="btn secondary">Save</button><span className="small muted">Changing the pay after release sends the offer back to draft.</span></div> : null}
              </fieldset>
            </form>
          </div>
          <div className="card">
            <h3>Offer letter</h3>
            <p>Status: <Badge tone={c.offerStatus === "Accepted" ? "ok" : c.offerStatus === "Declined" ? "bad" : c.offerStatus === "Released" ? "warn" : "grey"}>{c.offerStatus}</Badge></p>
            <p className="small muted">Monthly pay Rs {inr(offerTotal(c.offer), 0)} · released {c.offerReleasedAt ? dmy(c.offerReleasedAt.toISOString().slice(0, 10)) : "not yet"}{c.offerAcceptedAt ? ` · accepted ${dmy(c.offerAcceptedAt.toISOString().slice(0, 10))}` : ""}</p>
            <div className="btnrow">
              <Link className="btn secondary" href={`/hr/${c.id}/offer`} target="_blank"><Icon name="file" size={16} />View / print offer letter</Link>
              {editable ? <form action={offerAction.bind(null, c.id, "release")}><button className="btn">{c.offerStatus === "Draft" ? "Release offer" : "Release again"}</button></form> : null}
            </div>
            {editable && c.offerStatus !== "Draft" ? (
              <div className="btnrow">
                <form action={offerAction.bind(null, c.id, "accept")}><button className="btn ok">Candidate accepted</button></form>
                <form action={offerAction.bind(null, c.id, "decline")}><button className="btn danger">Declined</button></form>
              </div>
            ) : null}
            {editable ? (
              <>
                <hr style={{ border: 0, borderTop: "1px solid var(--line)", margin: "16px 0" }} />
                <h3>Next step</h3>
                <form action={offerAction.bind(null, c.id, "onboard")}><button className="btn" disabled={c.offerStatus !== "Accepted"}><Icon name="chevron" size={16} />Convert to onboarding</button></form>
                {c.offerStatus !== "Accepted" ? <p className="small muted">Possible once the candidate accepts the offer.</p> : null}
                <form action={offerAction.bind(null, c.id, "drop")} style={{ marginTop: 10 }}><button className="btn danger small">Drop candidate</button></form>
              </>
            ) : null}
          </div>
        </div>
      </>
    );
  }

  if (c.stage === "Onboarding") {
    const fields = [...joiningFields(), ...DECLARATIONS];
    const refs = await loadRefsFor(db, u.tenantId, { ...getResource("placements")!, fields }, [], u.siteIds);
    const empRefs = await loadRefsFor(db, u.tenantId, getResource("employees")!, [], u.siteIds);
    const values: Record<string, string | boolean> = { ...c.data };
    for (const x of JOINING_CHECKLIST) values[`chk_${x.key}`] = !!c.checklist?.[x.key];
    values.chk_policies = !!c.policiesAcceptedAt;
    values.chk_nda = !!c.ndaAcceptedAt;
    if (!values.employeeCode) values.employeeCode = await (await import("@/lib/services/joining")).nextEmployeeCode(db, u.tenantId);
    const [files, templates] = await Promise.all([listFiles(db, u.tenantId, { kind: "candidate", id: c.id }, u.siteIds), listTemplates(db, u.tenantId)]);
    const ready = !!c.policiesAcceptedAt && !!c.ndaAcceptedAt;
    return (
      <>
        {head}
        <div className="card" style={{ borderColor: ready ? "#bbf0d4" : undefined }}>
          <div className="toolbar" style={{ marginBottom: 0 }}>
            <div><h3 style={{ margin: 0 }}>Convert to employee</h3>
              <p className="small muted" style={{ margin: "4px 0 0" }}>{ready ? "Policies and NDA are accepted. Converting makes the employee record and the placement at the site." : "Save the form with the policies and the NDA ticked first."}</p></div>
            {canWrite ? <form action={convertAction.bind(null, c.id)}><button className="btn ok" disabled={!ready}><Icon name="check" size={16} />Convert to employee</button></form> : null}
          </div>
        </div>
        <div className="card">
          <h3>Employment form {c.formSubmittedAt ? <Badge tone="ok">Filled in</Badge> : c.formExpiresAt ? <Badge tone="warn">{c.formExpiresAt > new Date() ? "Waiting for the person" : "Link expired"}</Badge> : null}</h3>
          <p className="small muted">{c.formSubmittedAt ? `Filled in and confirmed by the person on ${dmy(c.formSubmittedAt.toISOString().slice(0, 10))}. The details are in the form below: check them with the documents.`
            : "The person fills in their own details through a private link and confirms them; they appear in the form below."}</p>
          {canWrite ? <EmploymentFormLink action={employmentFormAction.bind(null, c.id)} again={!!c.formExpiresAt} /> : null}
        </div>
        <div className="card">
          <h3>Letters to print and sign</h3>
          <p className="small muted">Filled in from the saved details below. Anything missing prints as a blank line.</p>
          <LetterLinks templates={templates.filter((t) => t.kind !== "experience")} who={`candidate=${c.id}`} />
        </div>
        <EmployeeFiles owner={{ kind: "candidate", id: c.id }} files={files} canWrite={canWrite} />
        <div className="card">
          <h3>Onboarding details</h3>
          <p className="small muted">Filled in from recruitment. Complete the personal, KYC, bank and pay details, tick the documents collected and the declarations, then save.</p>
          <RecordForm fields={fields} values={values} refs={{ ...refs, ...empRefs }} action={onboardingAction.bind(null, c.id)} readOnly={!canWrite} submitLabel="Save onboarding" />
        </div>
      </>
    );
  }

  return (
    <>
      {head}
      <div className="card"><p>{c.name} is now an employee.</p>{c.employeeId ? <Link className="btn" href={`/employees/${c.employeeId}`}>Open the employee record</Link> : null}</div>
    </>
  );
}
