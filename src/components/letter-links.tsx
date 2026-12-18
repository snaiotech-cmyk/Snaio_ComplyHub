import Link from "next/link";
import { KIND_NAMES } from "@/lib/hr-templates";

/** Every letter template in use, opened filled in for one candidate or employee. */
export function LetterLinks({ templates, who }: { templates: { id: number; kind: string; name: string }[]; who: string }) {
  if (!templates.length) return <p className="small muted">No letter templates in use. The Super Admin adds them under Masters › Letter templates.</p>;
  return <ul>{templates.map((t) => <li key={t.id}><Link href={`/hr/letter/${t.id}?${who}`} target="_blank">{t.name}</Link> <span className="small muted">{KIND_NAMES[t.kind] && KIND_NAMES[t.kind] !== t.name ? KIND_NAMES[t.kind] : ""}</span></li>)}</ul>;
}
