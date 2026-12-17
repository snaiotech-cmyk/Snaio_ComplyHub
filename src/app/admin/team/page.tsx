import { Badge, Flash, one, PageHead, type SP } from "@/components/ui";
import { getCurrentUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { listTeam } from "@/lib/services/platform";
import { addTeamAction, toggleTeamAction } from "../actions";

export const metadata = { title: "Developer Admin team" };

export default async function Team({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const me = await getCurrentUser();
  const team = await listTeam(getDb());
  return (
    <>
      <PageHead title="Developer Admin team" sub="People who run the platform with you. They see every company, plan, bug and chat." />
      <Flash ok={one(sp.ok)} err={one(sp.err)} />
      <div className="table-wrap"><table className="data"><thead><tr><th>Name</th><th>Email</th><th>Status</th><th>Last sign-in</th><th></th></tr></thead>
        <tbody>{team.map((x) => (
          <tr key={x.id}><td>{x.name}</td><td>{x.email}</td><td><Badge>{x.active ? "Active" : "Inactive"}</Badge>{x.emailVerifiedAt ? null : <span className="small muted"> email not confirmed yet</span>}</td>
            <td>{x.lastLoginAt ? x.lastLoginAt.toISOString().slice(0, 16).replace("T", " ") : ""}</td>
            <td>{x.id !== me?.id ? <form action={toggleTeamAction.bind(null, x.id)}><button className="btn secondary small">{x.active ? "Switch off" : "Switch on"}</button></form> : null}</td></tr>
        ))}</tbody>
      </table></div>
      <div className="card" style={{ maxWidth: 640 }}><h3>Add a team member</h3>
        <form action={addTeamAction}><div className="fields">
          <div className="field"><label>Name</label><input name="name" required /></div>
          <div className="field"><label>Email (their login)</label><input type="email" name="email" required /></div>
          <div className="field"><label>Starting password</label><input type="password" name="password" required autoComplete="new-password" /></div>
        </div><div className="btnrow"><button className="btn">Add</button></div></form>
      </div>
    </>
  );
}
