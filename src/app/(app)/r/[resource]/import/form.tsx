"use client";
import { useActionState } from "react";
import type { ImportState } from "../../actions";

export function ImportForm({ action }: { action: (s: ImportState, fd: FormData) => Promise<ImportState> }) {
  const [state, formAction, pending] = useActionState<ImportState, FormData>(action, {});
  return (
    <form action={formAction}>
      {state.done ? (
        <div className={`alert ${state.errors?.length ? "warn" : "ok"}`}>
          {state.inserted ?? 0} added, {state.updated ?? 0} updated, {state.errors?.length ?? 0} rows with problems.
          {state.errors?.length ? <ul className="errors">{state.errors.slice(0, 200).map((e, i) => <li key={i}>{e.line ? `Line ${e.line}: ` : ""}{e.message}</li>)}</ul> : null}
        </div>
      ) : null}
      <div className="field"><label htmlFor="file">CSV file</label><input id="file" name="file" type="file" accept=".csv,text/csv" required /></div>
      <div className="btnrow"><button className="btn" disabled={pending}>{pending ? "Importing..." : "Import"}</button></div>
    </form>
  );
}
