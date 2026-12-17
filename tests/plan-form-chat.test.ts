/**
 * Change #2: the plan fields posted by the company plan form (with feature switches), and the chat list's last message.
 * The form reading runs always; the chat list needs TEST_DATABASE_URL.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type postgres from "postgres";
import type { DB } from "@/lib/db";
import { readTenantPlanForm } from "@/lib/plan-form";
import { chatInbox, sendChat } from "@/lib/services/chat";
import { createCompany } from "@/lib/tenant-setup";
import { freshDb, testUrl } from "./helpers/db";

describe("company plan form", () => {
  it("reads the plan, switches, limits, add-ons and packages", () => {
    const fd = new FormData();
    for (const [k, v] of Object.entries({ planCode: "professional", billingCycle: "monthly", quantity: "2", agreedPrice: "", f_divisions: "on", f_whatsapp: "off", f_pdf: "",
      limit_siteHrs: "5", limit_sites: "-", limit_users: "", addon_sites: "2", pkg_growth: "1", pkg_other: "0" })) fd.set(k, v);
    const v = readTenantPlanForm(fd, ["growth", "other"]);
    expect(v).toMatchObject({ planCode: "professional", billingCycle: "monthly", quantity: 2, agreedPrice: null, featuresOn: ["divisions"], featuresOff: ["whatsapp"],
      limitsOverride: { siteHrs: 5, sites: null }, addons: { sites: 2 }, packages: [{ code: "growth", count: 1 }] });
    expect(v.limitsOverride).not.toHaveProperty("users");
  });
});

const d = testUrl ? describe : describe.skip;

d("chat list on Postgres", () => {
  let client: postgres.Sql;
  let db: DB;
  beforeAll(async () => { ({ client, db } = await freshDb()); });
  afterAll(async () => { await client?.end(); });

  it("lists conversations newest first with the last message and unread count", async () => {
    const a = await createCompany(db, { companyName: "Alpha Chat", ownerName: "A", ownerEmail: "a@chat.test", passwordHash: "x" });
    const b = await createCompany(db, { companyName: "Beta Chat", ownerName: "B", ownerEmail: "b@chat.test", passwordHash: "x" });
    await sendChat(db, a.tenant.id, "company", a.user.id, "Hello from Alpha");
    await sendChat(db, b.tenant.id, "company", b.user.id, "First from Beta");
    await sendChat(db, b.tenant.id, "developer", a.user.id, "Reply to Beta");
    const inbox = await chatInbox(db);
    expect(inbox.map((i) => i.company)).toEqual(["Beta Chat", "Alpha Chat"]);
    expect(inbox[0]).toMatchObject({ lastBody: "Reply to Beta", lastSide: "developer", unread: 1 });
    expect(inbox[1]).toMatchObject({ lastBody: "Hello from Alpha", lastSide: "company", unread: 1 });
  });
});
