import Link from "next/link";
import { and, eq, inArray } from "drizzle-orm";
import { redirect } from "next/navigation";
import { Badge, Flash, one, PageHead, type SP } from "@/components/ui";
import { audit, hashPassword, passwordProblem, requireUser, requireWriter } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { sites } from "@/lib/db/schema";
import { creatableRoles, roleLabel, isCompanyAdmin } from "@/lib/roles";
import { addUser, listDivisions, listUsers, setUserScope, toggleUser, transferOwnership, type Actor } from "@/lib/services/users";
import { LIMIT_WORDS, type LimitKey } from "@/lib/plans";
import { usage } from "@/lib/services/plans";

export const metadata = { title: "Users" };
const back = (k: "ok" | "err", m: string) => redirect(`/settings/users?${k}=${encodeURIComponent(m)}`);
const actorOf = (u: Awaited<ReturnType<typeof requireUser>>): Actor => ({ id: u.id, tenantId: u.tenantId, role: u.role, features: u.features, allowedSiteIds: u.allowedSiteIds });
const ids = (fd: FormData, k: string) => fd.getAll(k).map(Number);
const errOf = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong.");

async function addUserAction(fd: FormData) {
  "use server";
  const u = await requireWriter();
  const pw = String(fd.get("password") ?? "");
  const p = passwordProblem(pw);
  if (p) back("err", p);
  let msg: string;
  try {
    const email = String(fd.get("email") ?? "").trim().toLowerCase();
    const id = await addUser(getDb(), actorOf(u), {
      name: String(fd.get("name") ?? ""), email, role: String(fd.get("role") ?? ""), passwordHash: await hashPassword(pw),
      siteIds: ids(fd, "site"), divisionId: Number(fd.get("division")) || null, employeeCode: String(fd.get("employeeCode") ?? ""),
    });
    await audit(u, "user-add", "users", id, email);
    msg = `User ${email} added. Share the password with them privately; they can change it under My account after signing in.`;
  } catch (e) { back("err", errOf(e)); return; }
  back("ok", msg);
}

async function toggleUserAction(id: number) {
  "use server";
  const u = await requireWriter();
  let msg: string;
  try {
    const r = await toggleUser(getDb(), actorOf(u), id);
    await audit(u, r.active ? "user-activate" : "user-deactivate", "users", id);
    msg = `${r.email} ${r.active ? "activated" : "deactivated"}.`;
  } catch (e) { back("err", errOf(e)); return; }
  back("ok", msg);
}

async function scopeAction(id: number, fd: FormData) {
  "use server";
  const u = await requireWriter();
  let msg: string;
  try {
    const email = await setUserScope(getDb(), actorOf(u), id, { siteIds: ids(fd, "site"), divisionId: Number(fd.get("division")) || null });
    await audit(u, "user-scope", "users", id, `${email}: ${fd.getAll("site").join(",") || fd.get("division")}`);
    msg = `${email} updated. They sign in again to see the change.`;
  } catch (e) { back("err", errOf(e)); return; }
  back("ok", msg);
}

async function transferAction(fd: FormData) {
  "use server";
  const u = await requireWriter();
  try {
    const email = await transferOwnership(getDb(), actorOf(u), Number(fd.get("to")));
    await audit(u, "owner-transfer", "users", Number(fd.get("to")), email);
  } catch (e) { back("err", errOf(e)); return; }
  redirect("/login");
}

export default async function UsersPage({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const u = await requireUser();
  const db = getDb();
  const actor = actorOf(u);
  const list = await listUsers(db, actor);
  const roles = creatableRoles(u.role, u.features);
  const siteList = await db.select({ id: sites.id, code: sites.siteCode, name: sites.siteName }).from(sites)
    .where(and(eq(sites.tenantId, u.tenantId), u.allowedSiteIds ? inArray(sites.id, u.allowedSiteIds.length ? u.allowedSiteIds : [0]) : undefined)).orderBy(sites.siteCode);
  const divs = u.features.includes("divisions") ? await listDivisions(db, u.tenantId) : [];
  const used = await usage(db, u.tenantId);
  const loginKeys: LimitKey[] = ["users", "siteHrs", "divisionManagers"];
  const loginText = loginKeys.filter((k) => u.limits[k] !== 0 || used[k] > 0)
    .map((k) => `${LIMIT_WORDS[k]}: ${used[k]} of ${u.limits[k] ?? "no limit"}`).join(" · ");
  const siteName = new Map(siteList.map((s) => [s.id, s.code]));
  const scopeText = (x: (typeof list)[number]) =>
    x.role === "employee" ? "Own portal only"
      : x.role === "sitehr" ? (x.siteIds.map((s) => siteName.get(s) ?? `#${s}`).join(", ") || "No site yet")
      : x.role === "division" ? `${x.divisionName ?? "No division"} (${x.siteIds.length} sites)` : "All sites";
  const siteBoxes = (checked: number[]) => (
    <div className="checks">{siteList.map((s) => (
      <label key={s.id} className="check"><input type="checkbox" name="site" value={s.id} defaultChecked={checked.includes(s.id)} /> {s.code} {s.name}</label>
    ))}</div>
  );
  const divSelect = (v: number | null) => (
    <select name="division" defaultValue={v ?? ""}><option value="">Pick a division</option>{divs.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
  );
  const sub = u.role === "division"
    ? "You add and switch off Site HR logins for the sites of your division."
    : "Owner: everything, including licence and payments. Admin: everything except licence and adding Admins. Head office HR: day-to-day work on every site. Division Manager: the sites of one division. Site HR: their own sites only. Viewer: read only. Employee: their own portal (payslips, leave, check-in).";
  return (
    <>
      <PageHead title="Users" sub={sub} />
      <Flash ok={one(sp.ok)} err={one(sp.err)} />
      {u.role !== "sitehr" ? <p className="small muted">Logins in use: {loginText}.{u.role === "owner" ? <> <Link href="/settings/licence">Licence and add-ons</Link></> : null}</p> : null}
      {isCompanyAdmin(u.role) && u.features.includes("divisions") ? <p><Link href="/settings/divisions">Divisions: group sites under a Division Manager</Link></p> : null}
      <div className="table-wrap"><table className="data">
        <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Sites</th><th>Status</th><th>Last sign-in</th><th></th></tr></thead>
        <tbody>{list.map((x) => (
          <tr key={x.id}><td>{x.name}</td><td>{x.email}</td><td>{roleLabel(x.role)}</td><td>{scopeText(x)}</td><td><Badge>{x.active ? "Active" : "Inactive"}</Badge></td>
            <td>{x.lastLoginAt ? x.lastLoginAt.toISOString().slice(0, 16).replace("T", " ") : ""}</td>
            <td>{x.manageable ? (
              <div className="btnrow">
                <form action={toggleUserAction.bind(null, x.id)}><button className="btn secondary small">{x.active ? "Switch off" : "Switch on"}</button></form>
                {x.role === "sitehr" || (x.role === "division" && isCompanyAdmin(u.role)) ? (
                  <details><summary className="btn secondary small">{x.role === "sitehr" ? "Change sites" : "Change division"}</summary>
                    <form action={scopeAction.bind(null, x.id)}>{x.role === "sitehr" ? siteBoxes(x.siteIds) : divSelect(x.divisionId)}
                      <div className="btnrow"><button className="btn small">Save</button></div></form>
                  </details>
                ) : null}
              </div>
            ) : null}</td></tr>
        ))}</tbody>
      </table></div>
      <div className="grid g2" style={{ marginTop: 16 }}>
        {roles.length ? (
          <div className="card"><h3>Add a user</h3>
            <form action={addUserAction}><div className="fields">
              <div className="field"><label>Name</label><input type="text" name="name" required /></div>
              <div className="field"><label>Email (this is their login)</label><input type="email" name="email" required /></div>
              <div className="field"><label>Role</label><select name="role" defaultValue={roles.includes("sitehr") ? "sitehr" : roles.includes("admin") ? "admin" : "hr"}>
                {roles.map((r) => <option key={r} value={r}>{roleLabel(r)}</option>)}</select></div>
              <div className="field"><label>Starting password</label><input type="password" name="password" required autoComplete="new-password" /></div>
            </div>
              {roles.includes("sitehr") ? <><p className="muted">For a Site HR, tick their sites:</p>{siteBoxes([])}</> : null}
              {roles.includes("division") ? <div className="field"><label>For a Division Manager, their division</label>{divSelect(null)}</div> : null}
              {roles.includes("employee") ? <div className="field"><label>For an employee portal login, their Employee ID</label><input type="text" name="employeeCode" placeholder="e.g. FT-E001" />
                <div className="help">The worker signs in to see their payslips, leave and check-in. It does not count as an admin login.</div></div> : null}
              <div className="btnrow"><button className="btn">Add user</button></div></form></div>
        ) : null}
        <div className="card"><h3>My password</h3><p><Link href="/settings/account">Change my password</Link></p>
          {u.role === "owner" ? (
            <details style={{ marginTop: 12 }}><summary className="btn secondary small">Hand over ownership</summary>
              {list.some((x) => x.role === "admin" && x.active) ? (
                <form action={transferAction} style={{ marginTop: 8 }}>
                  <p className="small muted">The Admin you pick becomes the Owner (licence, payments, Admins). You become an Admin. Both of you sign in again.</p>
                  <div className="field"><label>New Owner</label><select name="to" required>{list.filter((x) => x.role === "admin" && x.active).map((x) => <option key={x.id} value={x.id}>{x.name} ({x.email})</option>)}</select></div>
                  <div className="btnrow"><button className="btn danger small">Hand over now</button></div>
                </form>
              ) : <p className="small muted" style={{ marginTop: 8 }}>Add the person as an Admin first; then hand over ownership here.</p>}
            </details>
          ) : null}
        </div>
      </div>
    </>
  );
}
