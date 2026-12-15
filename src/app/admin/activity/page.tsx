import { PageHead } from "@/components/ui";
import { getDb } from "@/lib/db";
import { platformActivity } from "@/lib/services/platform";

export const metadata = { title: "Activity" };

export default async function Activity() {
  const rows = await platformActivity(getDb(), 300);
  return (
    <>
      <PageHead title="Activity on the platform" sub="Sign-ins and changes in every company and by the Developer Admin team, newest first." />
      <div className="table-wrap"><table className="data"><thead><tr><th>Time</th><th>Company</th><th>Who</th><th>What</th><th>Detail</th></tr></thead>
        <tbody>{rows.map(({ a, email, company }) => (
          <tr key={a.id}><td className="nowrap">{a.at.toISOString().slice(0, 16).replace("T", " ")}</td><td>{company ?? "Developer Admin"}</td><td>{email}</td>
            <td>{a.action}{a.entity ? <span className="small muted"> {a.entity}{a.entityId ? ` #${a.entityId}` : ""}</span> : null}</td><td className="small">{a.detail}</td></tr>
        ))}</tbody>
      </table></div>
    </>
  );
}
