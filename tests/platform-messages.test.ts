/**
 * Step 4: email codes (first sign-in check and forgotten password), the email outbox, notifications, notices,
 * bug threads, chat with attachments, payments, renewal reminders and the Developer Admin numbers.
 * The pure file check runs always; the rest needs TEST_DATABASE_URL.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq, isNull } from "drizzle-orm";
import type postgres from "postgres";
import * as schema from "@/lib/db/schema";
import type { DB } from "@/lib/db";
import { roleAllowsPath } from "@/lib/roles";
import { createBug, getBug, listBugs, replyBug, updateBug } from "@/lib/services/bugs";
import { chatFile, chatFileType, chatUnread, readChat, sendChat } from "@/lib/services/chat";
import { sendMail } from "@/lib/services/mail";
import { listNotifications, markRead, sendNotice, unreadCount } from "@/lib/services/notify";
import { checkOtp, issueOtp, OTP_TRIES, resetPassword, ticketOwner, ticketUser } from "@/lib/services/otp";
import { listPayments, platformStats, recordPayment, renewalReminders } from "@/lib/services/platform";
import { today } from "@/lib/licence";
import { createCompany } from "@/lib/tenant-setup";
import { freshDb, testUrl } from "./helpers/db";

const bytes = (...b: number[]) => new Uint8Array([...b, ...new Array(20).fill(0x41)]);

describe("chat attachments", () => {
  it("accepts real files of the allowed kinds only", () => {
    expect(chatFileType("a.pdf", bytes(0x25, 0x50, 0x44, 0x46))).toEqual({ mime: "application/pdf" });
    expect(chatFileType("a.PNG", bytes(0x89, 0x50, 0x4e, 0x47))).toHaveProperty("mime", "image/png");
    expect(chatFileType("a.jpg", bytes(0xff, 0xd8, 0xff))).toHaveProperty("mime");
    expect(chatFileType("a.xlsx", bytes(0x50, 0x4b, 0x03, 0x04))).toHaveProperty("mime");
    expect(chatFileType("notes.txt", new TextEncoder().encode("hello"))).toHaveProperty("mime", "text/plain");
    expect(chatFileType("a.exe", bytes(0x4d, 0x5a))).toHaveProperty("error");
    expect(chatFileType("fake.pdf", bytes(0x4d, 0x5a))).toHaveProperty("error");
    expect(chatFileType("bin.txt", new Uint8Array([0x41, 0, 0x42]))).toHaveProperty("error");
    expect(chatFileType("big.pdf", new Uint8Array(5 * 1024 * 1024 + 1).fill(0x25))).toHaveProperty("error", "The file is larger than 5 MB.");
  });

  it("keeps chat and notifications away from Site HR and Division Managers", () => {
    for (const r of ["sitehr", "division"] as const) {
      expect(roleAllowsPath(r, "/chat")).toBe(false);
      expect(roleAllowsPath(r, "/notifications")).toBe(false);
    }
  });
});

const d = testUrl ? describe : describe.skip;

d("platform messages on Postgres", () => {
  let client: postgres.Sql;
  let db: DB;
  let devId: number;
  let a: { tenantId: number; ownerId: number };
  let b: { tenantId: number; ownerId: number };

  const company = async (name: string, email: string) => {
    const { tenant, user } = await createCompany(db, { companyName: name, ownerName: "Owner", ownerEmail: email, passwordHash: "x" });
    return { tenantId: tenant.id, ownerId: user.id };
  };
  const outbox = (to: string) => db.select().from(schema.emailOutbox).where(eq(schema.emailOutbox.toAddress, to));

  beforeAll(async () => {
    delete process.env.SMTP_HOST;
    delete process.env.DEVELOPER_EMAIL;
    ({ client, db } = await freshDb());
    [{ id: devId }] = await db.insert(schema.users).values({ email: "dev@platform.test", name: "Dev", passwordHash: "x", role: "superadmin", tenantId: null, emailVerifiedAt: new Date() }).returning({ id: schema.users.id });
    a = await company("Alpha Services", "owner@alpha.test");
    b = await company("Beta Services", "owner@beta.test");
  });
  afterAll(async () => { await client?.end(); });

  it("keeps mail in the outbox when no mail server is set", async () => {
    expect(await sendMail(db, { to: "x@y.test", subject: "Hi", text: "Body" })).toBe("not-configured");
    const [m] = await outbox("x@y.test");
    expect(m.status).toBe("not-configured");
    expect(m.body).toBe("Body");
  });

  it("checks a new user's email with a one-time code", async () => {
    const now = new Date("2026-12-15T10:00:00Z");
    const { ticket, code } = await issueOtp(db, a.ownerId, "verify", now);
    expect(code).toMatch(/^\d{6}$/);
    expect((await outbox("owner@alpha.test")).some((m) => m.subject.includes(code!))).toBe(true);
    expect(await ticketUser(db, ticket, "verify", now)).toEqual({ userId: a.ownerId, email: "owner@alpha.test" });
    expect(await ticketUser(db, ticket, "reset", now)).toBeNull();
    // a second code inside a minute is refused
    await expect(issueOtp(db, a.ownerId, "verify", new Date(now.getTime() + 30000))).rejects.toThrow(/less than a minute/);
    // wrong code, then the right one; it works once
    await expect(checkOtp(db, ticket, "verify", "000000" === code ? "111111" : "000000", now)).rejects.toThrow(/wrong or has expired/);
    expect(await checkOtp(db, ticket, "verify", code!, now)).toBe(a.ownerId);
    await expect(checkOtp(db, ticket, "verify", code!, now)).rejects.toThrow(/wrong or has expired/);
    expect(await ticketOwner(db, ticket, "verify")).toBe(a.ownerId);
  });

  it("expires codes, stops after too many tries and voids older codes", async () => {
    const t0 = new Date("2026-12-15T11:00:00Z");
    const first = await issueOtp(db, a.ownerId, "reset", t0);
    await expect(checkOtp(db, first.ticket, "reset", first.code!, new Date(t0.getTime() + 11 * 60000))).rejects.toThrow(/expired/);

    const t1 = new Date(t0.getTime() + 2 * 60000);
    const second = await issueOtp(db, a.ownerId, "reset", t1);
    await expect(checkOtp(db, first.ticket, "reset", first.code!, t1)).rejects.toThrow(/expired/); // replaced by the newer code
    const bad = second.code === "999999" ? "999998" : "999999";
    for (let i = 0; i < OTP_TRIES - 1; i++) await expect(checkOtp(db, second.ticket, "reset", bad, t1)).rejects.toThrow(/wrong/);
    await expect(checkOtp(db, second.ticket, "reset", bad, t1)).rejects.toThrow(/Too many/);
    await expect(checkOtp(db, second.ticket, "reset", second.code!, t1)).rejects.toThrow(/Too many/);

    const t2 = new Date(t1.getTime() + 2 * 60000);
    const third = await issueOtp(db, a.ownerId, "reset", t2);
    expect(await checkOtp(db, third.ticket, "reset", third.code!, t2)).toBe(a.ownerId);
    await db.insert(schema.sessions).values({ id: "s-alpha", userId: a.ownerId, expiresAt: new Date(Date.now() + 86400000) }).onConflictDoNothing();
    await resetPassword(db, a.ownerId, "new-hash");
    const [u] = await db.select().from(schema.users).where(eq(schema.users.id, a.ownerId));
    expect(u.passwordHash).toBe("new-hash");
    expect(u.emailVerifiedAt).not.toBeNull();
    expect(await db.select().from(schema.sessions).where(eq(schema.sessions.userId, a.ownerId))).toHaveLength(0);
  });

  it("gives an unknown email a ticket that never works", async () => {
    const { ticket, code } = await issueOtp(db, null, "reset");
    expect(code).toBeUndefined();
    expect(await ticketUser(db, ticket, "reset")).toBeNull();
    await expect(checkOtp(db, ticket, "reset", "123456")).rejects.toThrow(/wrong or has expired/);
  });

  it("sends a notice only to the chosen companies' Super Admins", async () => {
    const [hr] = await db.insert(schema.users).values({ email: "hr@alpha.test", name: "HR", passwordHash: "x", role: "sitehr", tenantId: a.tenantId }).returning();
    expect(await sendNotice(db, devId, "New PF rate", "Please check.", [a.tenantId])).toBe(1);
    expect((await listNotifications(db, a.tenantId)).map((n) => n.title)).toContain("New PF rate");
    expect((await listNotifications(db, b.tenantId)).map((n) => n.title)).not.toContain("New PF rate");
    expect((await outbox("owner@alpha.test")).some((m) => m.subject === "New PF rate")).toBe(true);
    expect(await outbox(hr.email)).toHaveLength(0);
    expect(await sendNotice(db, devId, "Holiday", "Office closed.")).toBe(2);
    await expect(sendNotice(db, devId, "", "x")).rejects.toThrow(/title/);

    const before = await unreadCount(db, a.tenantId);
    expect(before).toBeGreaterThanOrEqual(2);
    await markRead(db, a.tenantId);
    expect(await unreadCount(db, a.tenantId)).toBe(0);
    expect(await unreadCount(db, b.tenantId)).toBeGreaterThan(0);
  });

  it("runs a bug thread both ways and tells the company when it is closed", async () => {
    const bug = await createBug(db, a.tenantId, a.ownerId, { screen: "Monthly run", steps: "Run", actual: "Error", priority: "Urgent" });
    expect(bug.severity).toBe("Medium"); // unknown priority falls back
    const dev = await listNotifications(db, null);
    expect(dev[0].title).toContain(`bug #${bug.id}`);
    expect((await outbox("dev@platform.test")).some((m) => m.subject.includes(`#${bug.id}`))).toBe(true);

    await replyBug(db, bug.id, "developer", devId, "Looking at it", null);
    expect((await listNotifications(db, a.tenantId))[0].title).toContain(`Reply on your bug #${bug.id}`);
    // another company cannot see or answer it
    expect(await getBug(db, bug.id, b.tenantId)).toBeNull();
    await expect(replyBug(db, bug.id, "company", b.ownerId, "hi", b.tenantId)).rejects.toThrow(/not found/);

    await updateBug(db, bug.id, { status: "Closed", developerNotes: "Done", fixedInBuild: "v1.2" });
    const closed = await getBug(db, bug.id, a.tenantId);
    expect(closed!.b.status).toBe("Closed");
    expect(closed!.b.closedAt).not.toBeNull();
    expect((await listNotifications(db, a.tenantId))[0].title).toBe(`Your bug #${bug.id} is closed: Monthly run`);

    // the company answers: the bug opens again and the developers hear
    await replyBug(db, bug.id, "company", a.ownerId, "Still broken", a.tenantId);
    const again = await getBug(db, bug.id, a.tenantId);
    expect(again!.b.status).toBe("Open");
    expect(again!.b.closedAt).toBeNull();
    expect(again!.messages.map((m) => m.side)).toEqual(["developer", "company"]);
    expect((await listNotifications(db, null))[0].title).toContain(`Reply on bug #${bug.id}`);

    const high = await createBug(db, a.tenantId, a.ownerId, { screen: "Login", steps: "x", actual: "y", priority: "High" });
    const list = await listBugs(db, a.tenantId);
    expect(list[0].b.id).toBe(high.id); // High first
    expect(list.find((r) => r.b.id === bug.id)!.replies).toBe(2);
    expect(await listBugs(db, b.tenantId)).toHaveLength(0);
  });

  it("chats with attachments, counts unread and notifies once per unread stretch", async () => {
    const pdf = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31]);
    const devNotes = async () => (await listNotifications(db, null)).filter((n) => n.kind === "chat").length;
    const start = await devNotes();
    const m1 = await sendChat(db, b.tenantId, "company", b.ownerId, "Hello", { name: "invoice.pdf", bytes: pdf });
    await sendChat(db, b.tenantId, "company", b.ownerId, "Are you there?");
    expect(await devNotes()).toBe(start + 1);
    expect(await chatUnread(db, "developer", null)).toBe(2);
    await expect(sendChat(db, b.tenantId, "company", b.ownerId, "", { name: "x.exe", bytes: pdf })).rejects.toThrow(/Attach a PDF/);
    await expect(sendChat(db, b.tenantId, "company", b.ownerId, "  ")).rejects.toThrow(/Write a message/);

    const thread = await readChat(db, b.tenantId, "developer");
    expect(thread.map((r) => r.m.body)).toEqual(["Hello", "Are you there?"]);
    expect(thread[0].fileName).toBe("invoice.pdf");
    expect(await chatUnread(db, "developer", null)).toBe(0);
    expect(await chatFile(db, m1.fileId!, a.tenantId)).toBeNull(); // not another company's file
    expect((await chatFile(db, m1.fileId!, b.tenantId))!.mime).toBe("application/pdf");

    await sendChat(db, b.tenantId, "company", b.ownerId, "One more");
    expect(await devNotes()).toBe(start + 2); // a new stretch after reading
    await sendChat(db, b.tenantId, "developer", devId, "Yes, here");
    expect(await chatUnread(db, "company", b.tenantId)).toBe(1);
    expect((await listNotifications(db, b.tenantId))[0].title).toBe("Message from the ComplyHub team");
  });

  it("records a payment, extends the licence and shows it on the dashboard", async () => {
    const till = await recordPayment(db, a.tenantId, { amount: 12000, reference: "INV-9", by: devId });
    const [t] = await db.select().from(schema.tenants).where(eq(schema.tenants.id, a.tenantId));
    expect(t.status).toBe("active");
    expect(t.validTill).toBe(till);
    expect((await listPayments(db, a.tenantId))[0].p.amount).toBe(12000);
    expect((await listNotifications(db, a.tenantId))[0].title).toContain(`active till ${till}`);
    await expect(recordPayment(db, a.tenantId, { amount: Number.NaN, reference: "" })).rejects.toThrow(/amount/);

    const s = await platformStats(db);
    expect(s.counts.total).toBe(2);
    expect(s.counts.active).toBe(1);
    expect(s.counts.trial).toBe(1);
    expect(s.revenue.all).toBe(12000);
    expect(s.revenue.month).toBe(12000);
    expect(s.byPlan.reduce((n, p) => n + p.total, 0)).toBe(2);
  });

  it("reminds a company once before its free month ends", async () => {
    const now = today();
    const soon = new Date(Date.parse(now) + 3 * 86400000).toISOString().slice(0, 10);
    await db.update(schema.tenants).set({ trialEndsAt: soon }).where(eq(schema.tenants.id, b.tenantId));
    const count = async () => (await db.select().from(schema.notifications)
      .where(and(eq(schema.notifications.tenantId, b.tenantId), eq(schema.notifications.kind, "renewal")))).length;
    expect(await renewalReminders(db, now)).toBe(1);
    expect(await count()).toBe(1);
    await renewalReminders(db, now);
    expect(await count()).toBe(1); // safe to run again
    const dev = await db.select().from(schema.notifications).where(and(isNull(schema.notifications.tenantId), eq(schema.notifications.kind, "renewal")));
    expect(dev).toHaveLength(1);
    expect((await platformStats(db, now)).trialsEnding.map((c) => c.id)).toEqual([b.tenantId]);
  });
});
