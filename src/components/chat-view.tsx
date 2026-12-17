"use client";
/**
 * A chat conversation in the style of a phone messenger: bubbles, date dividers, read ticks, image previews,
 * a composer fixed at the bottom (Enter sends, Shift+Enter is a new line) and new messages every few seconds.
 * Used by the company ("Chat with us") and by the Developer Admin.
 */
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { Icon } from "./icons";

export type ChatRow = { id: number; side: string; body: string; fileId: number | null; fileName: string | null; fileSize: number | null; read: boolean; at: string };

const kb = (n: number | null) => (n == null ? "" : n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
const time = (iso: string) => new Date(iso).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
const dayKey = (iso: string) => new Date(iso).toDateString();
function dayLabel(iso: string) {
  const d = new Date(iso);
  const today = new Date();
  const y = new Date(); y.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return "Today";
  if (d.toDateString() === y.toDateString()) return "Yesterday";
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" });
}
const isImage = (name: string | null) => !!name && /\.(png|jpe?g)$/i.test(name);

function SendButton({ disabled }: { disabled: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button className="chat-send" disabled={disabled || pending} aria-label="Send" title="Send">
      {pending ? <span className="chat-spin" /> : <Icon name="send" size={19} />}
    </button>
  );
}

export function ChatView({ rows, me, otherName, otherSub, action, fileBase = "/api/chat-file/", refreshMs = 8000 }: {
  rows: ChatRow[]; me: "company" | "developer"; otherName: string; otherSub?: string;
  action: (fd: FormData) => void | Promise<void>; fileBase?: string; refreshMs?: number;
}) {
  const router = useRouter();
  const end = useRef<HTMLDivElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const last = rows[rows.length - 1]?.id ?? 0;
  const fileHref = (id: number) => `${fileBase}${id}`;

  // always show the newest message
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [last]);
  // new messages arrive without reloading the page
  useEffect(() => {
    const t = setInterval(() => { if (document.visibilityState === "visible") router.refresh(); }, refreshMs);
    return () => clearInterval(t);
  }, [router, refreshMs]);

  const items: React.ReactNode[] = [];
  let prevDay = "";
  rows.forEach((m, i) => {
    const d = dayKey(m.at);
    if (d !== prevDay) { items.push(<div key={`d${m.id}`} className="chat-day"><span>{dayLabel(m.at)}</span></div>); prevDay = d; }
    const mine = m.side === me;
    const next = rows[i + 1];
    const tail = !next || next.side !== m.side || dayKey(next.at) !== d;
    items.push(
      <div key={m.id} className={`bubble-row ${mine ? "mine" : "theirs"}`}>
        <div className={`bubble${tail ? " tail" : ""}`}>
          {m.fileId ? (
            isImage(m.fileName) ? (
              <a href={fileHref(m.fileId)} target="_blank" rel="noreferrer" className="bubble-img">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={fileHref(m.fileId)} alt={m.fileName ?? "image"} loading="lazy" />
              </a>
            ) : (
              <a href={fileHref(m.fileId)} target="_blank" rel="noreferrer" className="bubble-file">
                <span className="bubble-file-ico"><Icon name="file" size={20} /></span>
                <span className="bubble-file-text"><b>{m.fileName ?? "file"}</b><span>{kb(m.fileSize)} · {(m.fileName?.split(".").pop() ?? "").toUpperCase()}</span></span>
                <Icon name="download" size={18} />
              </a>
            )
          ) : null}
          {m.body ? <div className="bubble-text">{m.body}</div> : null}
          <div className="bubble-meta">{time(m.at)}{mine ? <span className={`ticks${m.read ? " read" : ""}`} title={m.read ? "Read" : "Sent"}>{m.read ? "✓✓" : "✓"}</span> : null}</div>
        </div>
      </div>,
    );
  });

  return (
    <div className="chat-pane">
      <div className="chat-head">
        <span className="chat-avatar">{otherName.split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase()}</span>
        <div><b>{otherName}</b>{otherSub ? <span>{otherSub}</span> : null}</div>
      </div>
      <div className="chat-body">
        {rows.length ? items : (
          <div className="chat-empty"><span className="chat-empty-ico"><Icon name="chat" size={26} /></span><b>No messages yet</b><span>Say hello below. Replies also reach you by email.</span></div>
        )}
        <div ref={end} />
      </div>
      <form ref={form} className="chat-compose" action={async (fd) => { await action(fd); setText(""); setFile(null); if (fileInput.current) fileInput.current.value = ""; }}>
        {file ? (
          <div className="chat-filechip"><Icon name="file" size={15} /><span>{file.name}</span><small>{kb(file.size)}</small>
            <button type="button" aria-label="Remove file" onClick={() => { setFile(null); if (fileInput.current) fileInput.current.value = ""; }}>×</button></div>
        ) : null}
        <div className="chat-compose-row">
          <label className="chat-attach" title="Attach a PDF, image, Excel, Word, CSV or text file up to 5 MB">
            <Icon name="paperclip" size={19} />
            <input ref={fileInput} type="file" name="file" accept=".pdf,.png,.jpg,.jpeg,.xlsx,.docx,.csv,.txt" hidden onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          </label>
          <textarea name="body" rows={1} value={text} placeholder="Type a message" onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); if (text.trim() || file) form.current?.requestSubmit(); } }} />
          <SendButton disabled={!text.trim() && !file} />
        </div>
      </form>
    </div>
  );
}
