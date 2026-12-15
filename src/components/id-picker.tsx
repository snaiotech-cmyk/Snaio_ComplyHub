"use client";
/**
 * Employee ID picker: type the Employee ID (or part of the name) and the worker's details fill in.
 * Submits the record id in a hidden input, so it replaces a drop-down of thousands of workers.
 */
import { useEffect, useRef, useState } from "react";
import type { WorkerLookup } from "@/lib/services/records";

export function IdPicker({ name, refKind, initial, required, disabled, id }: {
  name: string;
  refKind: "employees" | "placements";
  initial?: { id: number; label: string } | null;
  required?: boolean;
  disabled?: boolean;
  id?: string;
}) {
  const [text, setText] = useState(initial?.label ?? "");
  const [value, setValue] = useState<number | null>(initial?.id ?? null);
  const [picked, setPicked] = useState<WorkerLookup | null>(null);
  const [rows, setRows] = useState<WorkerLookup[]>([]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seq = useRef(0);

  const choose = (r: WorkerLookup) => {
    setValue(r.id);
    setPicked(r);
    setText(r.label);
    setOpen(false);
  };

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const search = (q: string) => {
    if (timer.current) clearTimeout(timer.current);
    if (q.trim().length < 2) { setRows([]); return; }
    timer.current = setTimeout(async () => {
      const mine = ++seq.current;
      setBusy(true);
      try {
        const res = await fetch(`/api/lookup?ref=${refKind}&q=${encodeURIComponent(q.trim())}`);
        const data = (await res.json()) as { rows?: WorkerLookup[] };
        if (mine !== seq.current) return;
        const list = data.rows ?? [];
        setRows(list);
        setOpen(true);
        // an exact Employee ID with one active line fills in straight away
        const exact = list.filter((r) => r.code.toLowerCase() === q.trim().toLowerCase());
        const active = exact.filter((r) => r.status === "Active");
        if (exact.length === 1 || active.length === 1) choose(active[0] ?? exact[0]);
      } finally {
        if (mine === seq.current) setBusy(false);
      }
    }, 250);
  };

  return (
    <div className="picker">
      <input type="hidden" name={name} value={value ?? ""} />
      <input
        id={id} type="text" value={text} disabled={disabled} required={required && !value} autoComplete="off" placeholder="Type Employee ID or name"
        onChange={(e) => { setText(e.target.value); setValue(null); setPicked(null); search(e.target.value); }}
        onFocus={() => rows.length && setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => { if (e.key === "Enter" && open && rows[0]) { e.preventDefault(); choose(rows[0]); } }}
      />
      {busy ? <div className="help">Searching...</div> : null}
      {open && rows.length ? (
        <ul className="picker-list">
          {rows.map((r) => <li key={r.id}><button type="button" onMouseDown={(e) => { e.preventDefault(); choose(r); }}>{r.label}</button></li>)}
        </ul>
      ) : null}
      {open && !busy && !rows.length && text.trim().length >= 2 ? <div className="help">No worker found with that ID.</div> : null}
      {picked ? (
        <div className="picker-card">
          <b>{picked.name}</b> ({picked.code}){picked.father ? `, ${picked.father}` : ""}
          {picked.site ? <div>{picked.siteName} ({picked.site}, {picked.state}) · {picked.designation} · joined {picked.doj}{picked.doe ? ` · left ${picked.doe}` : ""}</div> : null}
          <div>UAN {picked.uan || "-"} · ESI {picked.esiNo || "-"} · {picked.status}</div>
        </div>
      ) : null}
    </div>
  );
}
