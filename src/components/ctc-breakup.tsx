"use client";
import { useEffect, useRef, useState } from "react";
import type { CtcBreakup } from "@/lib/payroll/ctc";

const inr = (n: number) => n.toLocaleString("en-IN");

/** The salary worked out from a CTC: every component per month and per year, the employer's share and the take-home. */
export function BreakupTable({ b }: { b: CtcBreakup }) {
  const rows: [string, number][] = [["Basic", b.basic], ["Dearness allowance (DA)", b.da], ["House rent allowance (HRA)", b.hra], ["Conveyance", b.conveyance], ...b.lines.map((l): [string, number] => [l.name, l.amount]), ["Special allowance (balance)", b.special]];
  return (
    <table className="data breakup">
      <thead><tr><th>Component</th><th className="num">Per month (Rs)</th><th className="num">Per year (Rs)</th></tr></thead>
      <tbody>
        {rows.filter(([, v]) => v).map(([k, v]) => <tr key={k}><td>{k}</td><td className="num">{inr(v)}</td><td className="num">{inr(v * 12)}</td></tr>)}
        <tr><td><b>Gross pay</b></td><td className="num"><b>{inr(b.gross)}</b></td><td className="num"><b>{inr(b.gross * 12)}</b></td></tr>
        <tr><td>Employer PF <span className="small muted">on Rs {inr(b.pfWages)}</span></td><td className="num">{inr(b.employerPf)}</td><td className="num">{inr(b.employerPf * 12)}</td></tr>
        <tr><td>Employer ESI{b.employerEsi ? "" : <span className="small muted"> not covered</span>}</td><td className="num">{inr(b.employerEsi)}</td><td className="num">{inr(b.employerEsi * 12)}</td></tr>
      </tbody>
      <tfoot>
        <tr><td>Cost to company (CTC)</td><td className="num">{inr(b.ctc)}</td><td className="num">{inr(b.ctc * 12)}</td></tr>
        <tr><td>Take-home before PT and TDS <span className="small muted">(less PF {inr(b.employeePf)}{b.employeeEsi ? `, ESI ${inr(b.employeeEsi)}` : ""})</span></td><td className="num">{inr(b.takeHome)}</td><td className="num">{inr(b.takeHome * 12)}</td></tr>
      </tfoot>
    </table>
  );
}

/**
 * The CTC box of a salary form. With a CTC template chosen, typing the CTC opens the breakup; "Use this salary" fills
 * the pay fields of the same form.
 */
export function CtcField({ id, defaultValue, readOnly }: { id: string; defaultValue: string; readOnly?: boolean }) {
  const input = useRef<HTMLInputElement>(null), dialog = useRef<HTMLDialogElement>(null);
  const [b, setB] = useState<(CtcBreakup & { template: string }) | null>(null);
  const [msg, setMsg] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const field = (n: string) => input.current?.form?.elements.namedItem(n) as HTMLInputElement | null;
  async function work() {
    const ctc = Number(input.current?.value || 0), template = field("salaryTemplateId")?.value;
    if (!ctc) return setMsg("");
    if (!template) return setMsg("Choose a salary template first, then enter the CTC.");
    const r = await fetch(`/api/salary-breakup?template=${template}&ctc=${ctc}&site=${field("siteId")?.value ?? ""}`);
    const j = await r.json().catch(() => ({ error: "The breakup could not be worked out. Try again." }));
    if (!r.ok) { setB(null); return setMsg(j.error); }
    setMsg(""); setB(j); dialog.current?.showModal();
  }
  function use() {
    if (!b) return;
    for (const k of ["basic", "da", "hra", "conveyance", "special"] as const) { const e = field(k); if (e) e.value = String(b[k]); }
    dialog.current?.close();
    setMsg(`Filled in: gross pay Rs ${inr(b.gross)} a month.`);
  }
  return (
    <>
      <input ref={input} id={id} name="ctcMonthly" type="number" min={0} step="any" defaultValue={defaultValue} readOnly={readOnly}
        onChange={() => { clearTimeout(timer.current); timer.current = setTimeout(work, 900); }} />
      {readOnly ? null : <button type="button" className="btn secondary small" style={{ marginTop: 6 }} onClick={work}>Show the breakup</button>}
      {msg ? <div className="help">{msg}</div> : null}
      <dialog ref={dialog} className="modal" aria-label="Salary breakup">
        {b ? (
          <>
            <h3>Salary from the CTC · {b.template}</h3>
            {b.error ? <div className="alert err">{b.error}</div> : null}
            <BreakupTable b={b} />
            <div className="btnrow"><button type="button" className="btn" onClick={use} disabled={!!b.error}>Use this salary</button><button type="button" className="btn secondary" onClick={() => dialog.current?.close()}>Close</button></div>
          </>
        ) : null}
      </dialog>
    </>
  );
}
