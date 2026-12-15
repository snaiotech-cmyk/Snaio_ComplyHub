import type { ReactNode } from "react";

export type SP = Promise<Record<string, string | string[] | undefined>>;
export const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export function Flash({ ok, err }: { ok?: string; err?: string }) {
  return (
    <>
      {ok ? <div className="alert ok">{ok}</div> : null}
      {err ? <div className="alert err">{err}</div> : null}
    </>
  );
}

export function PageHead({ title, sub, actions }: { title: string; sub?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="topbar">
      <div>
        <h1>{title}</h1>
        {sub ? <div className="muted">{sub}</div> : null}
      </div>
      {actions ? <div className="actions">{actions}</div> : null}
    </div>
  );
}

const STATUS_CLASS: Record<string, string> = {
  Open: "grey", "Attendance Validated": "warn", "Payroll Processed": "", Approved: "ok", Locked: "ok",
  Active: "ok", Completed: "grey", Exited: "grey", Closed: "grey", Inactive: "grey",
  Critical: "bad", High: "bad", Medium: "warn", Low: "grey", Fixed: "ok", "Retest Passed": "ok", Rejected: "grey", "In Progress": "warn",
  Calculated: "warn", Paid: "ok", Pending: "warn", Done: "ok", trial: "warn", active: "ok", suspended: "bad",
};

export function Badge({ children, tone }: { children: string; tone?: "ok" | "warn" | "bad" | "grey" }) {
  const cls = tone ? tone : children.startsWith("BELOW") ? "bad" : children.startsWith("OK") ? "ok" : children.startsWith("Not checked") ? "warn" : STATUS_CLASS[children] ?? "";
  return <span className={`badge ${cls}`}>{children}</span>;
}

export function Kpi({ label, value, sub, tone }: { label: string; value: ReactNode; sub?: ReactNode; tone?: 1 | 2 | 3 | 4 | 5 | 6 }) {
  return (
    <div className={`kpi${tone ? ` c${tone}` : ""}`}>
      <div className="label">{label}</div>
      <div className="value">{value}</div>
      {sub ? <div className="sub">{sub}</div> : null}
    </div>
  );
}
