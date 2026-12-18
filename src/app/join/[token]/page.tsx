import type { Metadata } from "next";
import { Brand } from "@/components/brand";
import { RecordForm } from "@/components/record-form";
import { getDb } from "@/lib/db";
import { PRODUCT } from "@/lib/format";
import type { FieldDef } from "@/lib/resource-types";
import { employmentFields, openEmploymentForm } from "@/lib/services/employment-form";
import { JOINING_CHECKLIST } from "@/lib/services/joining";
import { submitFormAction } from "./actions";

// the address holds the private key: never indexed, never passed on as a referrer
export const metadata: Metadata = { title: "Employment form", robots: { index: false, follow: false }, referrer: "no-referrer" };

const CONFIRM: FieldDef = { name: "confirm", label: "I confirm that these details are true and complete", type: "checkbox", section: "Confirmation" };
const BRING = ["aadhaar", "pan", "govid", "bank", "photo", "age", "education", "experience"];

export default async function EmploymentFormPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const f = await openEmploymentForm(getDb(), token);
  return (
    <main className="public-form">
      <div className="logo"><Brand product={PRODUCT} size={30} /></div>
      {!f ? <div className="card"><h1>This link does not work any more</h1><p>It has expired or a newer link was sent. Ask the company&apos;s HR to send the employment form again.</p></div>
        : f.state === "done" ? <div className="card"><h1>Thank you, {f.name}</h1><p>{f.company} has received your employment form. If something needs a change, tell the HR: they can send you the form again.</p></div>
          : (
            <>
              <div className="card"><h1>Employment form</h1>
                <p>{f.company}{f.position ? ` · ${f.position}` : ""}. Fill in your details as they are in your documents, then confirm and send. Fields marked * are needed.</p>
                <p className="small muted">Documents to bring on the day of joining:</p>
                <ul className="small muted">{JOINING_CHECKLIST.filter((x) => BRING.includes(x.key)).map((x) => <li key={x.key}>{x.label}</li>)}</ul></div>
              <div className="card"><RecordForm fields={[...employmentFields(), CONFIRM]} values={f.values} refs={{}} action={submitFormAction.bind(null, token)} submitLabel="Confirm and send" /></div>
            </>
          )}
    </main>
  );
}
