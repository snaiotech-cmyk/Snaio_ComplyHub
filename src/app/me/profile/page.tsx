import { eq } from "drizzle-orm";
import { Flash, one, type SP } from "@/components/ui";
import { requireEmployee } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { employees } from "@/lib/db/schema";
import { dmy } from "@/lib/format";
import { TAX_REGIMES } from "@/lib/services/portal";
import { declarationAction } from "../actions";

export const metadata = { title: "My details" };

/** Last four digits only: the full Aadhaar, PAN and bank account are never shown in the portal. */
const mask = (v: string | null | undefined) => (v ? `•••• ${v.slice(-4)}` : "–");

export default async function MyProfile({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const u = await requireEmployee();
  const [e] = await getDb().select().from(employees).where(eq(employees.id, u.employeeId));
  const rows: [string, string][] = [
    ["Employee ID", e.employeeCode], ["Name", `${e.salutation ? e.salutation + " " : ""}${e.name}`], ["Father / spouse", e.fatherSpouseName ?? "–"],
    ["Date of birth", dmy(e.dateOfBirth)], ["Phone", e.contactNo ?? "–"], ["Email", e.email ?? "–"], ["Address", e.permanentAddress ?? "–"],
    ["UAN", e.uan ?? "–"], ["ESI No", e.esiNo ?? "–"], ["Aadhaar", mask(e.aadhaar)], ["PAN", mask(e.pan)], ["Bank", `${e.bankName ?? "–"} ${mask(e.accountNumber)}`],
  ];
  return (
    <>
      <Flash ok={one(sp.ok)} err={one(sp.err)} />
      <div className="card"><h2>My details</h2>
        <table className="data"><tbody>{rows.map(([k, v]) => <tr key={k}><td className="muted">{k}</td><td>{v}</td></tr>)}</tbody></table>
        <p className="small muted">Something wrong? Tell your HR; they change it in your employee record.</p>
      </div>
      <div className="card"><h2>Income tax declaration</h2>
        <form action={declarationAction}><div className="fields">
          <div className="field"><label>Tax regime</label><select name="taxRegime" defaultValue={e.taxRegime}>{TAX_REGIMES.map((r) => <option key={r} value={r}>{r} regime</option>)}</select></div>
          <div className="field"><label>Section 80C (Rs a year, old regime)</label><input type="number" name="declared80C" min={0} step={1} defaultValue={e.declared80C} /></div>
          <div className="field"><label>Other deductions (Rs a year, old regime)</label><input type="number" name="otherDeclarations" min={0} step={1} defaultValue={e.otherDeclarations} /></div>
        </div><div className="btnrow"><button className="btn">Save declaration</button></div></form>
        <p className="small muted">Keep your proofs (LIC, PPF, rent receipts); HR may ask for them before the year ends.</p>
      </div>
    </>
  );
}
