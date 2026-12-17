"use client";
/**
 * The assistant: a chat button at the bottom right of every screen. It answers from the built-in FAQ and the person's
 * own map (next step, where they stopped, what waits for approval), links straight to the right screen and can raise
 * a bug. Rule-based; no outside AI service.
 */
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Icon } from "./icons";

type Msg = { from: "me" | "bot"; text: string; links?: { label: string; href: string }[]; chips?: string[]; bugForm?: boolean };

export function Assistant({ name }: { name: string }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [bug, setBug] = useState("");
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [msgs, open]);

  async function send(q: string, opts: { silent?: boolean } = {}) {
    if (busy) return;
    if (!opts.silent) setMsgs((m) => [...m, { from: "me", text: q }]);
    setBusy(true);
    try {
      const r = await fetch("/api/assistant", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ q }) });
      const data = await r.json();
      setMsgs((m) => [...m, { from: "bot", ...data }]);
    } catch {
      setMsgs((m) => [...m, { from: "bot", text: "I could not reach the server. Please try again." }]);
    } finally { setBusy(false); }
  }

  async function sendBug() {
    if (!bug.trim()) return;
    setMsgs((m) => [...m, { from: "me", text: bug }]);
    setBusy(true);
    try {
      const r = await fetch("/api/assistant", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ bug: { screen: path, what: bug } }) });
      const data = await r.json();
      setMsgs((m) => [...m, { from: "bot", ...data }]);
      setBug("");
    } finally { setBusy(false); }
  }

  function toggle() {
    const next = !open;
    setOpen(next);
    if (next && !msgs.length) void send("", { silent: true });
  }

  return (
    <>
      <button className={`asst-fab no-print${open ? " open" : ""}`} onClick={toggle} aria-label={open ? "Close the assistant" : "Ask the assistant"} title="Ask the assistant">
        <Icon name={open ? "plus" : "sparkles"} size={22} />
      </button>
      {open ? (
        <div className="asst no-print" role="dialog" aria-label="Assistant">
          <div className="asst-head"><span className="asst-ava"><Icon name="sparkles" size={18} /></span><div><b>ComplyHub assistant</b><span>Your next steps, how-tos and help</span></div>
            <button onClick={() => setOpen(false)} aria-label="Close">×</button></div>
          <div className="asst-body">
            {msgs.map((m, i) => (
              <div key={i} className={`asst-msg ${m.from}`}>
                <div className="asst-bubble">{m.text}
                  {m.links?.length ? <div className="asst-links">{m.links.map((l) => <Link key={l.href + l.label} href={l.href} onClick={() => setOpen(false)}>{l.label} →</Link>)}</div> : null}
                </div>
                {m.chips?.length && i === msgs.length - 1 ? <div className="asst-chips">{m.chips.map((c) => <button key={c} onClick={() => void send(c)}>{c}</button>)}</div> : null}
                {m.bugForm && i === msgs.length - 1 ? (
                  <div className="asst-bug"><textarea value={bug} onChange={(e) => setBug(e.target.value)} placeholder={`What went wrong on ${path}?`} rows={3} />
                    <button className="btn small" disabled={busy || !bug.trim()} onClick={() => void sendBug()}>Send bug report</button></div>
                ) : null}
              </div>
            ))}
            {busy ? <div className="asst-msg bot"><div className="asst-bubble asst-typing"><span /><span /><span /></div></div> : null}
            <div ref={end} />
          </div>
          <form className="asst-input" onSubmit={(e) => { e.preventDefault(); if (text.trim()) { void send(text.trim()); setText(""); } }}>
            <input type="text" value={text} onChange={(e) => setText(e.target.value)} placeholder={`Ask anything, ${name.split(" ")[0]}…`} aria-label="Your question" />
            <button aria-label="Send" disabled={!text.trim() || busy}><Icon name="send" size={17} /></button>
          </form>
        </div>
      ) : null}
    </>
  );
}
