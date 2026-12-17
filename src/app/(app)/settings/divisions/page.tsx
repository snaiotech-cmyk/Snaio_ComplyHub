import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { Flash, one, PageHead, type SP } from "@/components/ui";
import { audit, requireCompanyAdmin, requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { sites } from "@/lib/db/schema";
import { deleteDivision, listDivisions, saveDivision } from "@/lib/services/users";
import { isCompanyAdmin } from "@/lib/roles";

export const metadata = { title: "Divisions" };
const back = (k: "ok" | "err", m: string) => redirect(`/settings/divisions?${k}=${encodeURIComponent(m)}`);
const errOf = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong.");

async function saveAction(id: number | null, fd: FormData) {
  "use server";
  const u = await requireCompanyAdmin("divisions");
  let msg: string;
  try {
    const name = String(fd.get("name") ?? "");
    const d = await saveDivision(getDb(), u.tenantId, { id: id ?? undefined, name, siteIds: fd.getAll("site").map(Number) });
    await audit(u, id ? "division-edit" : "division-add", "divisions", d, name);
    msg = `Division "${name.trim()}" saved. Its manager signs in again to see the change.`;
  } catch (e) { back("err", errOf(e)); return; }
  back("ok", msg);
}

async function deleteAction(id: number) {
  "use server";
  const u = await requireCompanyAdmin("divisions");
  try {
    await deleteDivision(getDb(), u.tenantId, id);
    await audit(u, "division-delete", "divisions", id);
  } catch (e) { back("err", errOf(e)); return; }
  back("ok", "Division deleted.");
}

export default async function Divisions({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const u = await requireUser("divisions");
  if (!isCompanyAdmin(u.role)) redirect("/settings/users");
  const db = getDb();
  const list = await listDivisions(db, u.tenantId);
  const siteList = await db.select({ id: sites.id, code: sites.siteCode, name: sites.siteName, state: sites.stateName }).from(sites).where(eq(sites.tenantId, u.tenantId)).orderBy(sites.siteCode);
  const owner = new Map<number, string>();
  for (const d of list) for (const s of d.siteIds) owner.set(s, d.name);
  const form = (d: (typeof list)[number] | null) => (
    <form action={saveAction.bind(null, d?.id ?? null)}>
      <div className="fields"><div className="field"><label>Division name</label><input type="text" name="name" defaultValue={d?.name ?? ""} required placeholder="e.g. South (TN + KA)" /></div></div>
      <div className="checks">{siteList.map((s) => {
        const other = owner.get(s.id);
        const mine = d?.siteIds.includes(s.id) ?? false;
        return <label key={s.id} className="check"><input type="checkbox" name="site" value={s.id} defaultChecked={mine} disabled={!!other && !mine} /> {s.code} {s.name}{s.state ? ` (${s.state})` : ""}{other && !mine ? ` · in ${other}` : ""}</label>;
      })}</div>
      <div className="btnrow"><button className="btn small">{d ? "Save" : "Add division"}</button></div>
    </form>
  );
  return (
    <>
      <PageHead title="Divisions" sub="Group sites (by state or any mix) under a Division Manager. A site belongs to one division at most. Add the manager on the Users page." />
      <Flash ok={one(sp.ok)} err={one(sp.err)} />
      <div className="grid g2">
        {list.map((d) => (
          <div className="card" key={d.id}><h3>{d.name}</h3>
            <p className="muted">Manager: {d.managers.join(", ") || "none yet"} · {d.siteIds.length} sites</p>
            {form(d)}
            {!d.managers.length ? <form action={deleteAction.bind(null, d.id)}><button className="btn secondary small">Delete division</button></form> : null}
          </div>
        ))}
        <div className="card"><h3>New division</h3>{form(null)}</div>
      </div>
    </>
  );
}
