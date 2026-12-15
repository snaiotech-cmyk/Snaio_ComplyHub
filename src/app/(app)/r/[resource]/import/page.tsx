import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHead } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { featureForResource } from "@/lib/plans";
import { getResource } from "@/lib/resources";
import { importAction } from "../../actions";
import { ImportForm } from "./form";

export default async function ImportPage({ params }: { params: Promise<{ resource: string }> }) {
  const { resource } = await params;
  const res = getResource(resource);
  if (!res || !res.importable) notFound();
  await requireUser(featureForResource(res.key));
  const cols = res.fields.filter((f) => !f.readOnly);
  return (
    <>
      <PageHead title={`Import ${res.title.toLowerCase()}`} actions={<Link className="btn secondary" href={`/r/${res.key}`}>Back to list</Link>} />
      <div className="card">
        <ImportForm action={importAction.bind(null, res.key)} />
      </div>
      <div className="card">
        <h3>How the file should look</h3>
        <p>First row = column titles. Use the titles below (or the field names from the ComplyHub Creator app). Dates may be 2026-12-31 or 31-Dec-2026.
          {["employees", "clients", "sites", "pay-components", "salary-templates"].includes(res.key) ? " Rows with an existing code are updated, not duplicated." : ""}</p>
        <p><a className="btn secondary small" href={`/api/export/${res.key}?template=1`}>Download empty template</a></p>
        <div className="table-wrap"><table className="data"><thead><tr><th>Column</th><th>Required</th><th>Allowed values</th></tr></thead><tbody>
          {cols.map((f) => (
            <tr key={f.name}><td>{f.label}</td><td>{f.required ? "Yes" : ""}</td>
              <td className="small">{f.options ? f.options.join(", ") : f.type === "ref" ? "Code or name of an existing record" : f.type === "checkbox" ? "true / false" : f.type}</td></tr>
          ))}
        </tbody></table></div>
      </div>
    </>
  );
}
