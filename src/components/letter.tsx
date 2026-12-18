import { PrintButton } from "@/components/print-button";
import { dmy, inr } from "@/lib/format";
import type { Letter } from "@/lib/services/letters";

/** A letter from a template on the company letterhead, ready to print or save as PDF. */
export function LetterView({ l }: { l: Letter }) {
  const lh = l.letterhead;
  // a certificate is addressed to anyone and needs no acceptance
  const certificate = l.kind === "experience";
  return (
    <div className="doc letter">
      <div className="no-print btnrow" style={{ marginBottom: 12 }}><PrintButton /></div>
      <div className="lh">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {lh.logo ? <img src={`data:${lh.logo.mime};base64,${lh.logo.data}`} alt="" /> : null}
        <div><div className="lh-name">{lh.name}</div><div className="lh-ids">{lh.address}</div></div>
      </div>
      <p style={{ textAlign: "right" }}>Date: {dmy(l.date)}</p>
      {certificate ? null : <p>To,<br /><b>{l.name}</b>{l.mobile ? <><br />Mobile: {l.mobile}</> : null}{l.email ? <><br />Email: {l.email}</> : null}</p>}
      <h1 style={{ textAlign: "left" }}>{l.title}</h1>
      {l.blocks.map((b, i) => (b.type === "text" ? <p key={i} style={{ whiteSpace: "pre-line" }}>{b.text}</p> : (
        <table key={i} className="kv" style={{ display: "table" }}>
          <thead><tr><th>Pay component</th><th className="num">Per month (Rs)</th><th className="num">Per year (Rs)</th></tr></thead>
          <tbody>{l.pay.map((p) => <tr key={p.label}><td>{p.label}</td><td className="num">{inr(p.amount, 0)}</td><td className="num">{inr(p.amount * 12, 0)}</td></tr>)}</tbody>
          <tfoot><tr><td>Gross pay</td><td className="num">{inr(l.total, 0)}</td><td className="num">{inr(l.total * 12, 0)}</td></tr></tfoot>
        </table>
      )))}
      <div className="sign"><div>For {lh.name}<br /><br /><br />{lh.signatory || "Authorised signatory"}{lh.signatoryDesignation ? `, ${lh.signatoryDesignation}` : ""}</div>{certificate ? null : <div>Accepted by<br /><br /><br />{l.name}</div>}</div>
    </div>
  );
}
