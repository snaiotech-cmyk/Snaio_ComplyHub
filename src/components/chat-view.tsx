/** A chat conversation and the box to write in (used by the company and by the Developer Admin). */
type Row = { m: { id: number; side: string; body: string; fileId: number | null; readAt: Date | null; createdAt: Date }; fileName: string | null; fileSize: number | null };

const when = (d: Date) => d.toISOString().slice(0, 16).replace("T", " ");
const kb = (n: number | null) => (n == null ? "" : n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

export function ChatView({ rows, me, otherName, action, fileHref }: {
  rows: Row[]; me: "company" | "developer"; otherName: string; action: (fd: FormData) => void | Promise<void>; fileHref: (id: number) => string;
}) {
  return (
    <div className="card">
      <div className="chat">
        {rows.length ? rows.map(({ m, fileName, fileSize }) => (
          <div key={m.id} className={`msg ${m.side === me ? "mine" : ""}`}>
            {m.body}
            {m.fileId ? <div><a href={fileHref(m.fileId)}>📎 {fileName ?? "file"}</a> <span className="small muted">{kb(fileSize)}</span></div> : null}
            <div className="meta">{m.side === me ? "You" : otherName} · {when(m.createdAt)}{m.side === me ? (m.readAt ? " · read" : " · not read yet") : ""}</div>
          </div>
        )) : <p className="small muted">No messages yet. Write the first one below.</p>}
        <span id="end" />
      </div>
      <form action={action} style={{ marginTop: 10 }}>
        <div className="field"><textarea name="body" placeholder="Write a message…" /></div>
        <div className="btnrow">
          <input type="file" name="file" accept=".pdf,.png,.jpg,.jpeg,.xlsx,.docx,.csv,.txt" />
          <button className="btn">Send</button>
        </div>
        <p className="small muted">Attach a PDF, image, Excel, Word, CSV or text file up to 5 MB.</p>
      </form>
    </div>
  );
}
