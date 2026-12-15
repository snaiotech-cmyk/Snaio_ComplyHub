import { NotificationList } from "@/components/notification-list";
import { Flash, one, PageHead, type SP } from "@/components/ui";
import { getDb } from "@/lib/db";
import { listNotifications } from "@/lib/services/notify";
import { readAllAction } from "../actions";

export const metadata = { title: "Notifications" };

export default async function AdminNotifications({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const rows = await listNotifications(getDb(), null, 200);
  return (
    <>
      <PageHead title="Notifications" sub="New sign-ups, bugs, replies, chat messages and renewals. The same arrive by email." actions={<form action={readAllAction}><button className="btn secondary small">Mark all read</button></form>} />
      <Flash ok={one(sp.ok)} err={one(sp.err)} />
      <NotificationList rows={rows} />
    </>
  );
}
