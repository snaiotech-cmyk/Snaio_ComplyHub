import Link from "next/link";
import { Flash, one, PageHead, type SP } from "@/components/ui";
import { Icon } from "@/components/icons";
import { requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { pendingApprovals, type ApprovalItem } from "@/lib/services/approvals";
import { decideAction } from "./actions";

export const metadata = { title: "Approvals" };

const KIND: Record<ApprovalItem["kind"], { label: string; icon: string }> = {
  payroll: { label: "Payroll", icon: "play" }, transfer: { label: "Transfers", icon: "swap" }, exit: { label: "Exit and F&F", icon: "logout" },
  leave: { label: "Leave requests", icon: "leaf" }, attendance: { label: "Attendance corrections", icon: "calendar" }, site: { label: "New sites", icon: "pin" },
};

/** Everything waiting for this person's approval, grouped; the bell counts these. */
export default async function Approvals({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const u = await requireUser("approvals");
  const items = await pendingApprovals(getDb(), { id: u.id, tenantId: u.tenantId, role: u.role, siteIds: u.siteIds, features: u.features });
  const kinds = (Object.keys(KIND) as ApprovalItem["kind"][]).filter((k) => items.some((i) => i.kind === k));
  const canWrite = u.licence.canWrite;
  return (
    <>
      <PageHead title="Approvals" sub="What waits for your approval. Open payroll, transfers and exits to check them; approve leave, corrections and new sites here." />
      <Flash ok={one(sp.ok)} err={one(sp.err)} />
      {!items.length ? (
        <div className="card empty"><div className="ico"><Icon name="check" size={24} /></div><b>Nothing waits for your approval.</b></div>
      ) : kinds.map((k) => (
        <div key={k} className="card">
          <h3><Icon name={KIND[k].icon} size={16} /> {KIND[k].label} <span className="nav-badge">{items.filter((i) => i.kind === k).length}</span></h3>
          <div className="approval-list">
            {items.filter((i) => i.kind === k).map((i) => (
              <div key={`${k}${i.id}`} className="approval-row">
                <div className="approval-text"><b>{i.title}</b><span>{i.detail}</span><small>{i.at.toISOString().slice(0, 16).replace("T", " ")}</small></div>
                {(k === "leave" || k === "attendance" || k === "site") && canWrite ? (
                  <div className="btnrow" style={{ marginTop: 0 }}>
                    <form action={decideAction.bind(null, k, i.id, true)}><button className="btn ok small">Approve</button></form>
                    <form action={decideAction.bind(null, k, i.id, false)} className="btnrow" style={{ marginTop: 0 }}><input type="text" name="note" placeholder="Reason (optional)" style={{ width: 160 }} /><button className="btn danger small">Reject</button></form>
                  </div>
                ) : <Link className="btn small" href={i.href}>Open and decide</Link>}
              </div>
            ))}
          </div>
        </div>
      ))}
    </>
  );
}
