/** HTML view of a document model: the same content as the PDF and Excel downloads. */
import { fmtCell, headRows, type DocModel, type DocSection } from "@/lib/registers/model";
import type { Letterhead } from "@/lib/services/snapshot";

function LetterheadView({ lh }: { lh: Letterhead }) {
  return (
    <div className="lh">
      {lh.logo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={`data:${lh.logo.mime};base64,${lh.logo.data}`} alt="" />
      ) : null}
      <div>
        <div className="lh-name">{lh.name}</div>
        {lh.address ? <div className="small">{lh.address}</div> : null}
        {lh.ids.length ? <div className="lh-ids">{lh.ids.map(([k, v]) => `${k}: ${v}`).join("  |  ")}</div> : null}
      </div>
    </div>
  );
}

function Section({ s, lh, first, official }: { s: DocSection; lh: Letterhead; first: boolean; official?: boolean }) {
  const heads = s.table?.groups?.length ? headRows(s.table) : null;
  const body = (
    <>
      {official ? null : first || s.newPage ? <LetterheadView lh={lh} /> : s.compact ? <div><b>{lh.name}</b></div> : null}
      {s.formNo ? <div className="formno">{s.formNo}</div> : null}
      {s.rule ? <div className="subtitle">{s.rule}</div> : null}
      {s.title ? <h1>{s.title}</h1> : null}
      {s.subtitle ? <div className="subtitle">{s.subtitle}</div> : null}
      {s.boxes?.length ? <table className="boxes"><tbody>{s.boxes.map((b, i) => <tr key={i}>{b.map((v, j) => (j % 2 ? <td key={j} colSpan={j === b.length - 1 && b.length < 4 ? 3 : 1}><b>{fmtCell(v)}</b></td> : <th key={j}>{fmtCell(v)}</th>))}</tr>)}</tbody></table> : null}
      {s.meta?.length ? <div className="meta">{s.meta.map(([k, v], i) => <div key={i}>{k}: <b>{fmtCell(v)}</b></div>)}</div> : null}
      {s.kv?.length ? (
        <table className="kv" style={{ marginBottom: 10 }}><tbody>{s.kv.map(([k, v], i) => <tr key={i}><td>{k}</td><td>{fmtCell(v)}</td></tr>)}</tbody></table>
      ) : null}
      {s.table ? (
        <table className={official ? (s.table.columns.length > 22 ? "form-xwide" : s.table.columns.length > 14 ? "form-wide" : undefined) : undefined}>
          <thead>
            {heads ? <><tr>{heads.top.map((h) => <th key={h.at} colSpan={h.span} rowSpan={h.down ? 2 : 1}>{h.label}</th>)}</tr><tr>{heads.sub.map((h) => <th key={h.at}>{h.label}</th>)}</tr></>
              : <tr>{s.table.columns.map((c, i) => <th key={i} style={c.share ? { width: `${c.share * 100}%` } : undefined}>{c.label}</th>)}</tr>}
            {s.table.numbers ? <tr className="nums">{s.table.numbers.map((n, i) => <th key={i}>{n}</th>)}</tr> : null}
          </thead>
          <tbody>
            {s.table.rows.map((r, i) => (
              <tr key={i}>{r.map((v, j) => <td key={j} className={s.table!.columns[j]?.num ? "num" : undefined}>{fmtCell(v, s.table!.columns[j])}</td>)}</tr>
            ))}
            {s.table.rows.length === 0 ? <tr><td colSpan={s.table.columns.length}>{s.table.empty ?? "NIL"}</td></tr> : null}
          </tbody>
          {s.table.footer && s.table.rows.length ? (
            <tfoot><tr>{s.table.footer.map((v, j) => <td key={j} className={s.table!.columns[j]?.num ? "num" : undefined}>{fmtCell(v, s.table!.columns[j])}</td>)}</tr></tfoot>
          ) : null}
        </table>
      ) : null}
      {s.paragraphs?.map((p, i) => <p key={i} className={s.table ? "small" : undefined}>{p}</p>)}
      {s.signature ? (
        <div className="sign"><span>{s.sign?.left ?? "Date: ____________   Place: ____________"}</span>
          <span>{s.sign?.right ?? "Signature of contractor / authorised signatory"}<br />{lh.signatory} {lh.signatoryDesignation ? `(${lh.signatoryDesignation})` : ""}</span></div>
      ) : null}
    </>
  );
  if (s.compact) return <div className={official ? "slip slip-form" : "slip"}>{body}</div>;
  return <div className={s.newPage ? "page-break" : undefined} style={{ marginBottom: 18 }}>{body}</div>;
}

export function DocView({ doc, unverified }: { doc: DocModel; unverified?: boolean }) {
  return (
    <>
      {doc.sections.map((s, i) => <Section key={i} s={s} lh={doc.letterhead} first={i === 0} official={doc.official} />)}
      {doc.notes?.map((n, i) => <p key={i} className="small">{n}</p>)}
    </>
  );
}
