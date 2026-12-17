import { Badge } from "@/components/ui";

type Row = { id: number; createdAt: Date; docKey: string; title: string; formNo: string; format: string; label: string; userName: string; query: string };

const FORMAT_LABEL: Record<string, string> = { view: "viewed / printed", pdf: "PDF", xlsx: "Excel", zip: "ZIP", file: "file", csv: "CSV" };

/** Links that make the same document again from today's data (approved months keep their frozen details). */
function again(r: Row) {
  // Quick Generate: made again from the same uploaded batch
  const batch = /^batch=(\d+)$/.exec(r.query)?.[1];
  if (batch) return r.docKey === "pack"
    ? [[`/api/quick/${batch}/pack?format=pdf`, "PDFs"], [`/api/quick/${batch}/pack?format=xlsx`, "Excel"]]
    : [[`/quick/${batch}/print/${r.docKey}`, "View"], [`/api/quick/${batch}/${r.docKey}?format=pdf`, "PDF"], [`/api/quick/${batch}/${r.docKey}?format=xlsx`, "Excel"]];
  // nothing kept to make it from (older Quick Generate entries)
  if (!r.query) return [];
  if (r.docKey.startsWith("file-")) return [[`/api/files/${r.docKey.slice(5)}?${r.query}`, "Download again"]];
  if (r.docKey === "pack") return [[`/api/docs/pack?${r.query}&format=pdf`, "PDFs"], [`/api/docs/pack?${r.query}&format=xlsx`, "Excel"]];
  return [[`/reports/print/${r.docKey}?${r.query}`, "View"], [`/api/docs/${r.docKey}?${r.query}&format=pdf`, "PDF"], [`/api/docs/${r.docKey}?${r.query}&format=xlsx`, "Excel"]];
}

export function HistoryTable({ rows }: { rows: Row[] }) {
  if (!rows.length) return <p className="small muted">Nothing generated yet.</p>;
  return (
    <div className="table-wrap"><table className="data">
      <thead><tr><th>When</th><th>Document</th><th>Months and sites</th><th>How</th><th>By</th><th>Again</th></tr></thead>
      <tbody>{rows.map((r) => (
        <tr key={r.id}>
          <td className="nowrap small">{r.createdAt.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}</td>
          <td>{r.title}{r.formNo ? <div className="small muted">{r.formNo}</div> : null}</td>
          <td className="small">{r.label}</td>
          <td><Badge tone="grey">{FORMAT_LABEL[r.format] ?? r.format}</Badge></td>
          <td className="small">{r.userName}</td>
          <td className="nowrap small">{again(r).length ? again(r).map(([href, l], i) => <span key={href}>{i ? " · " : ""}<a href={href}>{l}</a></span>) : <span className="muted">—</span>}</td>
        </tr>
      ))}</tbody>
    </table></div>
  );
}
