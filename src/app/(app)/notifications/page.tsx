import { redirect } from "next/navigation";
import { NotificationList } from "@/components/notification-list";
import { PageHead } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { listNotifications, markRead } from "@/lib/services/notify";
import { isCompanyAdmin } from "@/lib/roles";

export const metadata = { title: "Notifications" };

export default async function Notifications() {
  const u = await requireUser();
  if (!isCompanyAdmin(u.role)) redirect("/dashboard");
  const db = getDb();
  const rows = await listNotifications(db, u.tenantId, 200);
  // opening the list reads them; they stay marked "new" on this view
  await markRead(db, u.tenantId, rows.filter((r) => !r.readAt).map((r) => r.id));
  return (
    <>
      <PageHead title="Notifications" sub="Notices from the ComplyHub team, replies to your bugs, chat messages and licence reminders. The same come to your email." />
      <NotificationList rows={rows} />
    </>
  );
}
