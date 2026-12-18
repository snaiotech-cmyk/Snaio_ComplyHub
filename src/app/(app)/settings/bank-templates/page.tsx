import Link from "next/link";
import { Flash, one, PageHead, type SP } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { BANK_TOKENS, bankTemplateList, bankTemplateView } from "@/lib/services/bank-templates";
import { addBankTemplateAction, bankTemplateAction } from "./actions";

export const metadata = { title: "Bank templates" };

export default async function BankTemplates({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const u = await requireUser("statutory-files");
  const db = getDb();
  const canWrite = u.licence.canWrite;
  const list = await Promise.all((await bankTemplateList(db, u.tenantId)).map((t) => bankTemplateView(db, u.tenantId, t.id)));
  return (
    <>
      <PageHead title="Bank templates" sub="Upload your bank's own Excel template once. Every month ComplyHub writes the salaries into it."
        actions={<Link className="btn secondary" href="/r/bank-layouts">CSV and text layouts</Link>} />
      <Flash ok={one(sp.ok)} err={one(sp.err)} />
      {canWrite ? (
        <form className="card" action={addBankTemplateAction}>
          <h3>Upload a template</h3>
          <div className="fields">
            <div className="field"><label htmlFor="bt_name">Bank *</label><input id="bt_name" type="text" name="bankName" required maxLength={100} placeholder="For example Indian Bank" /></div>
            <div className="field"><label htmlFor="bt_file">Template (Excel .xlsx) *</label><input id="bt_file" type="file" name="file" accept=".xlsx" required /></div>
            <div className="field"><label htmlFor="bt_acc">Our debit account number</label><input id="bt_acc" type="text" name="debitAccount" maxLength={40} /></div>
            <div className="field"><label htmlFor="bt_mode">Payment mode text</label><input id="bt_mode" type="text" name="paymentMode" maxLength={40} placeholder="NEFT" /></div>
          </div>
          <div className="btnrow"><button className="btn">Upload</button></div>
        </form>
      ) : null}
      {!list.length ? <div className="card empty">No bank template yet.</div> : null}
      {list.map((t) => (
        <details className="card" key={t.id} open={one(sp.open) === String(t.id)}>
          <summary><b>{t.bankName}</b> <span className="small muted">sheet {t.sheet}, headings in row {t.headerRow}, {Object.keys(t.columns).length} of {t.headings.length} columns filled</span></summary>
          <form action={bankTemplateAction.bind(null, t.id)} style={{ marginTop: 12 }}>
            <fieldset disabled={!canWrite} style={{ border: 0, padding: 0, margin: 0 }}>
              <div className="table-wrap"><table className="data">
                <thead><tr><th>Column in the bank&apos;s file</th><th>What goes in it</th><th>Fixed text</th></tr></thead>
                <tbody>{t.headings.map((h) => {
                  const v = t.columns[h.col] ?? "", fixed = v.startsWith("=");
                  return (
                    <tr key={h.col}><td>{h.text}</td>
                      <td><select name={`col_${h.col}`} defaultValue={fixed ? "=" : v} aria-label={`What goes in ${h.text}`}><option value="">(leave empty)</option>{BANK_TOKENS.map((k) => <option key={k.key} value={k.key}>{k.label}</option>)}<option value="=">Fixed text</option></select></td>
                      <td><input type="text" name={`txt_${h.col}`} defaultValue={fixed ? v.slice(1) : ""} maxLength={99} aria-label={`Fixed text for ${h.text}`} /></td></tr>
                  );
                })}</tbody>
              </table></div>
              <div className="fields" style={{ marginTop: 12 }}>
                <div className="field"><label htmlFor={`acc${t.id}`}>Our debit account number</label><input id={`acc${t.id}`} type="text" name="debitAccount" defaultValue={t.debitAccount ?? ""} /></div>
                <div className="field"><label htmlFor={`mode${t.id}`}>Payment mode text</label><input id={`mode${t.id}`} type="text" name="paymentMode" defaultValue={t.paymentMode ?? ""} placeholder="NEFT" /></div>
              </div>
              <div className="btnrow"><button className="btn">Save columns</button><button className="btn danger small" name="what" value="remove">Remove template</button></div>
            </fieldset>
          </form>
        </details>
      ))}
    </>
  );
}
