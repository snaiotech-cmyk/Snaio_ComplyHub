import { publishActsAction } from "@/app/admin/acts/actions";

/** Sends every change of the statutory master to the companies, with or without telling them. */
export function PublishActs({ back }: { back: string }) {
  return (
    <form action={publishActsAction} className="card btnrow" style={{ alignItems: "center" }}>
      <input type="hidden" name="back" value={back} />
      <button className="btn">Publish to every company</button>
      <label className="check"><input type="checkbox" name="notify" defaultChecked /> Notify their Super Admins (in the app and by email)</label>
      <span className="small muted">Sends new acts, new documents and edits. On every plan.</span>
    </form>
  );
}
