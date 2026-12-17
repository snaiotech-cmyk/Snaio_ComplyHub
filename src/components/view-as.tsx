import { clearViewAction, setViewAction } from "@/app/view-actions";
import { Icon } from "./icons";

export interface ViewOptions { divisions: { id: number; name: string }[]; sites: { id: number; name: string; code: string }[]; employees: boolean }

/** "View as" menu in the top bar: see the app as a division, a site or one employee sees it. */
export function ViewAsMenu({ o, active }: { o: ViewOptions; active: boolean }) {
  if (!o.divisions.length && !o.sites.length && !o.employees) return null;
  return (
    <details className="viewas">
      <summary className="top-search" title="See what a division, a site or an employee sees"><Icon name="eye" size={15} /><span>View as</span></summary>
      <div className="viewas-pop">
        {o.divisions.length ? (
          <form action={setViewAction}><label>Division Manager view</label>
            <div className="viewas-row"><select name="view" required defaultValue="">{[<option key="" value="" disabled>Pick a division</option>, ...o.divisions.map((d) => <option key={d.id} value={`div:${d.id}`}>{d.name}</option>)]}</select><button className="btn small">View</button></div>
          </form>
        ) : null}
        {o.sites.length ? (
          <form action={setViewAction}><label>Site view</label>
            <div className="viewas-row"><select name="view" required defaultValue="">{[<option key="" value="" disabled>Pick a site</option>, ...o.sites.map((s) => <option key={s.id} value={`site:${s.id}`}>{s.code} · {s.name}</option>)]}</select><button className="btn small">View</button></div>
          </form>
        ) : null}
        {o.employees ? (
          <form action={setViewAction}><label>Employee view</label>
            <div className="viewas-row"><input type="text" name="empCode" required placeholder="Employee ID, e.g. FT-E001" /><button className="btn small">View</button></div>
          </form>
        ) : null}
        {active ? <form action={clearViewAction}><button className="btn secondary small" style={{ width: "100%" }}>Back to my own view</button></form> : null}
      </div>
    </details>
  );
}

/** The strip at the top while viewing as someone else. */
export function ViewAsBanner({ kind, label }: { kind: "division" | "site" | "employee"; label: string }) {
  const what = kind === "division" ? "Division Manager" : kind === "site" ? "Site" : "Employee";
  return (
    <div className="viewas-banner no-print">
      <Icon name="eye" size={16} />
      <span>Viewing as <b>{what}: {label}</b>. You see what they see; changes are recorded under your own name.</span>
      <form action={clearViewAction}><button className="btn small">Back to my view</button></form>
    </div>
  );
}
