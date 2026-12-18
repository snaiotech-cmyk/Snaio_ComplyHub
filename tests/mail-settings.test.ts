/**
 * Email settings on screen: the encrypted password, saving and checking the form, which settings win
 * (screen over server settings), the developer addresses and the test email.
 * The encryption checks run always; the rest needs TEST_DATABASE_URL.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import type postgres from "postgres";
import * as schema from "@/lib/db/schema";
import type { DB } from "@/lib/db";
import { open, seal } from "@/lib/secret-box";
import { clearMailCache, clearMailSettings, developerAddresses, mailConfigured, mailProblem, mailStatus, saveMailSettings, sendHttpsMail, sendMail, sendTestMail, setMailTransport, splitFrom, verifyHttpsMail, type MailConfig } from "@/lib/services/mail";
import { developerEmails } from "@/lib/services/notify";
import { freshDb, testUrl } from "./helpers/db";

describe("secret box", () => {
  beforeAll(() => { process.env.APP_SECRET = "test-secret-one"; });

  it("encrypts and reads back, never storing the plain text", () => {
    const s = seal("my mailbox password");
    expect(s).not.toContain("my mailbox password");
    expect(s.startsWith("v1:")).toBe(true);
    expect(open(s)).toBe("my mailbox password");
    expect(seal("same")).not.toBe(seal("same"));
  });

  it("returns null for another key or damaged data", () => {
    const s = seal("pw");
    process.env.APP_SECRET = "test-secret-two";
    expect(open(s)).toBeNull();
    process.env.APP_SECRET = "test-secret-one";
    expect(open(s.slice(0, -2) + "xx")).toBeNull();
    expect(open("garbage")).toBeNull();
  });
});

describe("mail set-up mistakes", () => {
  it("names a website used as the mail server", () => {
    expect(mailProblem({ host: "google.com", user: "a@gmail.com", fromAddr: "a@gmail.com" })).toMatch(/website.*smtp\.gmail\.com/);
    expect(mailProblem({ host: "www.hostinger.com", user: "a@b.in", fromAddr: "a@b.in" })).toMatch(/smtp\.hostinger\.com/);
  });
  it("checks Gmail's server and From address, and the example From", () => {
    expect(mailProblem({ host: "smtp.office365.com", user: "a@gmail.com", fromAddr: "a@gmail.com" })).toMatch(/smtp\.gmail\.com/);
    // a "Send mail as" alias verified in Gmail is allowed
    expect(mailProblem({ host: "smtp.gmail.com", user: "a@gmail.com", fromAddr: "no-reply@x.in" })).toBeNull();
    expect(mailProblem({ host: "smtp.hostinger.com", user: "a@b.in", fromAddr: "no-reply@yourdomain.com" })).toMatch(/still the example/);
    expect(mailProblem({ host: "smtp.gmail.com", user: "a@gmail.com", fromAddr: "a@gmail.com" })).toBeNull();
  });
  it("allows HTTPS API providers even when user is a Gmail address", () => {
    expect(mailProblem({ host: "api.brevo.com", user: "a@gmail.com", fromAddr: "a@gmail.com" })).toBeNull();
    expect(mailProblem({ host: "api.resend.com", user: "", fromAddr: "onboarding@resend.dev" })).toBeNull();
  });
});

describe("HTTPS email APIs", () => {
  const realFetch = globalThis.fetch;
  const cfg = (host: string): MailConfig => ({ host, port: 443, security: "https", user: "", pass: "api-key-123", from: "ComplyHub <sender@example.com>", developerEmail: "" });

  it("splits From addresses cleanly", () => {
    expect(splitFrom("ComplyHub <a@b.com>")).toEqual({ name: "ComplyHub", email: "a@b.com" });
    expect(splitFrom("a@b.com")).toEqual({ email: "a@b.com" });
  });

  it("verifies and sends through Resend (including restricted sending keys)", async () => {
    const calls: { url: string; init?: RequestInit }[] = [];
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, init });
      if (url.endsWith("/domains")) return new Response(JSON.stringify({ name: "restricted_api_key", message: "Sending only" }), { status: 401 });
      return new Response(JSON.stringify({ id: "msg_1" }), { status: 200 });
    }) as typeof fetch;
    try {
      await expect(verifyHttpsMail(cfg("api.resend.com"))).resolves.toBeUndefined();
      await sendHttpsMail(cfg("api.resend.com"), "ComplyHub <onboarding@resend.dev>", { to: "u@example.com", subject: "Hi", text: "Code 123456" });
      expect(calls[0].url).toBe("https://api.resend.com/domains");
      expect(calls[1].url).toBe("https://api.resend.com/emails");
      expect(JSON.parse(String(calls[1].init?.body))).toEqual({
        from: "ComplyHub <onboarding@resend.dev>",
        to: ["u@example.com"],
        subject: "Hi",
        text: "Code 123456",
      });
    } finally {
      globalThis.fetch = realFetch;
    }
  });

  it("verifies and sends through Brevo", async () => {
    const calls: { url: string; init?: RequestInit }[] = [];
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, init });
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }) as typeof fetch;
    try {
      await expect(verifyHttpsMail(cfg("api.brevo.com"))).resolves.toBeUndefined();
      await sendHttpsMail(cfg("api.brevo.com"), "ComplyHub <snaiotech@gmail.com>", { to: "u@example.com", subject: "OTP", text: "654321" });
      expect(calls[0].url).toBe("https://api.brevo.com/v3/account");
      expect(calls[1].url).toBe("https://api.brevo.com/v3/smtp/email");
      expect(JSON.parse(String(calls[1].init?.body))).toEqual({
        sender: { name: "ComplyHub", email: "snaiotech@gmail.com" },
        to: [{ email: "u@example.com" }],
        subject: "OTP",
        textContent: "654321",
      });
    } finally {
      globalThis.fetch = realFetch;
    }
  });
});

const d = testUrl ? describe : describe.skip;

d("email settings on Postgres", () => {
  let client: postgres.Sql;
  let db: DB;
  const good = { host: "smtp.example.com", port: "465", security: "ssl", user: "no-reply@example.com", pass: "s3cret!", from: "ComplyHub <no-reply@example.com>", developerEmail: "" };

  beforeAll(async () => {
    process.env.APP_SECRET = "test-secret-one";
    for (const k of ["SMTP_HOST", "SMTP_PORT", "SMTP_USER", "SMTP_PASS", "MAIL_FROM", "DEVELOPER_EMAIL"]) delete process.env[k];
    setMailTransport(undefined);
    ({ client, db } = await freshDb());
  });
  beforeEach(() => clearMailCache());
  afterAll(async () => {
    for (const k of ["SMTP_HOST", "DEVELOPER_EMAIL"]) delete process.env[k];
    await client?.end();
  });

  it("is not set up with nothing saved and no server settings", async () => {
    expect(await mailConfigured(db)).toBe(false);
    expect((await mailStatus(db)).source).toBe("none");
    expect((await sendTestMail(db, "me@example.com")).status).toBe("not-configured");
  });

  it("uses the server settings when nothing is saved on screen", async () => {
    process.env.SMTP_HOST = "smtp.server.test";
    process.env.DEVELOPER_EMAIL = "env-dev@example.com";
    clearMailCache();
    const st = await mailStatus(db);
    expect(st.source).toBe("server");
    expect(st.config?.host).toBe("smtp.server.test");
    expect(st.config).not.toHaveProperty("pass");
    expect(await developerAddresses(db)).toEqual(["env-dev@example.com"]);
  });

  it("refuses bad settings in plain language", async () => {
    await expect(saveMailSettings(db, { ...good, host: "smtp example" }, null)).rejects.toThrow(/mail server name/);
    await expect(saveMailSettings(db, { ...good, port: "99999" }, null)).rejects.toThrow(/Port/);
    await expect(saveMailSettings(db, { ...good, security: "x" }, null)).rejects.toThrow(/protected/);
    await expect(saveMailSettings(db, { ...good, from: "" }, null)).rejects.toThrow(/From address/);
    await expect(saveMailSettings(db, { ...good, from: "not an email" }, null)).rejects.toThrow(/not valid/);
    await expect(saveMailSettings(db, { ...good, developerEmail: "a@b.com, nope" }, null)).rejects.toThrow(/developer email/);
    await expect(saveMailSettings(db, { ...good, pass: "" }, null)).rejects.toThrow(/password/);
    expect(await db.select().from(schema.platformSettings)).toHaveLength(0);
  });

  it("saves the settings with the password encrypted, and they win over the server settings", async () => {
    await saveMailSettings(db, { ...good, host: " SMTP.Example.com ", developerEmail: "dev1@example.com ,dev2@example.com" }, null);
    const [row] = await db.select().from(schema.platformSettings).where(eq(schema.platformSettings.key, "mail"));
    expect(JSON.stringify(row.value)).not.toContain("s3cret!");
    const st = await mailStatus(db);
    expect(st).toMatchObject({ source: "screen", passSaved: true, passUnreadable: false });
    expect(st.config).toMatchObject({ host: "smtp.example.com", port: 465, security: "ssl", developerEmail: "dev1@example.com, dev2@example.com" });
    expect(await mailConfigured(db)).toBe(true);
    expect(await developerEmails(db)).toEqual(["dev1@example.com", "dev2@example.com"]);
  });

  it("keeps the saved password when the field is left blank", async () => {
    const before = (await db.select().from(schema.platformSettings))[0].value as { passSealed: string };
    await saveMailSettings(db, { ...good, port: "587", security: "starttls", pass: "" }, null);
    const after = (await db.select().from(schema.platformSettings))[0].value as { passSealed: string; port: number };
    expect(after.passSealed).toBe(before.passSealed);
    expect(after.port).toBe(587);
  });

  it("asks for the password again when the server secret changed", async () => {
    process.env.APP_SECRET = "another-secret";
    clearMailCache();
    const st = await mailStatus(db);
    expect(st.passUnreadable).toBe(true);
    expect(await mailConfigured(db)).toBe(false);
    await expect(saveMailSettings(db, { ...good, pass: "" }, null)).rejects.toThrow(/password/);
    process.env.APP_SECRET = "test-secret-one";
  });

  it("sends the test email through the saved server and records a failure", async () => {
    await saveMailSettings(db, { ...good, host: "127.0.0.1", port: "1", security: "starttls" }, null);
    const r = await sendTestMail(db, "me@example.com");
    expect(r.status).toBe("failed");
    expect(r.error).toBeTruthy();
    const [m] = await db.select().from(schema.emailOutbox).where(eq(schema.emailOutbox.toAddress, "me@example.com")).orderBy(schema.emailOutbox.id).limit(1).offset(1);
    expect(m.status).toBe("failed");
    await expect(sendTestMail(db, "not-an-email")).rejects.toThrow(/valid email/);
  }, 60_000);

  it("keeps a sign-in code readable in the outbox when sending failed", async () => {
    expect(await sendMail(db, { to: "code@example.com", subject: "ComplyHub code: 123456", text: "Your code is 123456", secret: true })).toBe("failed");
    const [m] = await db.select().from(schema.emailOutbox).where(eq(schema.emailOutbox.toAddress, "code@example.com"));
    expect(m.body).toContain("123456");
  }, 60_000);

  it("removing the settings goes back to the server settings", async () => {
    await clearMailSettings(db);
    expect((await mailStatus(db)).source).toBe("server");
    delete process.env.SMTP_HOST;
    clearMailCache();
    expect(await mailConfigured(db)).toBe(false);
  });
});
