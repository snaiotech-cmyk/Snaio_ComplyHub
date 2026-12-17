/**
 * Email. Every email is written to email_outbox with what happened to it.
 * The SMTP server comes from Developer Admin > Email settings (saved in platform_settings, password encrypted).
 * When nothing is saved there, the server settings SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS and MAIL_FROM are used.
 * With neither, nothing is sent and the outbox row says "not-configured", so a local copy works without a mail server.
 */
import { eq } from "drizzle-orm";
import nodemailer from "nodemailer";
import type { DB } from "../db";
import { emailOutbox, platformSettings } from "../db/schema";
import { PRODUCT } from "../format";
import { open, seal } from "../secret-box";

export interface Mail { to: string; subject: string; text: string; tenantId?: number | null; /** a sign-in code: not kept in the outbox once real email is set up */ secret?: boolean }

/** How the connection is protected: "ssl" = TLS from the start (port 465), "starttls" = upgrade after connecting (587). */
export type MailSecurity = "ssl" | "starttls";

export interface MailConfig { host: string; port: number; security: MailSecurity; user: string; pass: string; from: string; developerEmail: string }

/** What is stored in platform_settings under the key "mail". */
interface StoredMail { host: string; port: number; security: MailSecurity; user: string; passSealed: string | null; from: string; developerEmail: string }

export interface MailStatus {
  /** where the settings come from: this screen, the server settings, or nowhere */
  source: "screen" | "server" | "none";
  config: Omit<MailConfig, "pass"> | null;
  passSaved: boolean;
  /** a password is saved but cannot be read (APP_SECRET or DATABASE_URL changed): enter it again */
  passUnreadable: boolean;
}

const MAIL_KEY = "mail";
const CACHE_MS = 30_000;
let cache: { at: number; status: MailStatus; config: MailConfig | null } | null = null;
let transport: { sig: string; t: nodemailer.Transporter } | null = null;
/** For tests: a fixed transport (null = not configured); undefined = use the settings. */
let override: nodemailer.Transporter | null | undefined;

/** For tests: swap the transport (null = not configured, undefined = back to the settings). */
export function setMailTransport(t: nodemailer.Transporter | null | undefined) { override = t; }
export function clearMailCache() { cache = null; }

function fromEnv(): MailConfig | null {
  const host = process.env.SMTP_HOST?.trim();
  if (!host) return null;
  const port = Number(process.env.SMTP_PORT || 587);
  return { host, port, security: port === 465 ? "ssl" : "starttls", user: process.env.SMTP_USER ?? "", pass: process.env.SMTP_PASS ?? "",
    from: process.env.MAIL_FROM ?? "", developerEmail: process.env.DEVELOPER_EMAIL ?? "" };
}

async function load(db: DB) {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache;
  const [row] = await db.select().from(platformSettings).where(eq(platformSettings.key, MAIL_KEY));
  let status: MailStatus;
  let config: MailConfig | null;
  if (row) {
    const s = row.value as StoredMail;
    const pass = s.passSealed ? open(s.passSealed) : "";
    const { passSealed: _, ...rest } = s;
    status = { source: "screen", config: rest, passSaved: !!s.passSealed, passUnreadable: !!s.passSealed && pass === null };
    config = pass === null ? null : { ...rest, pass };
  } else {
    const env = fromEnv();
    if (env) {
      const { pass, ...rest } = env;
      status = { source: "server", config: rest, passSaved: !!pass, passUnreadable: false };
    } else status = { source: "none", config: null, passSaved: false, passUnreadable: false };
    config = env;
  }
  return (cache = { at: Date.now(), status, config });
}

export async function mailStatus(db: DB): Promise<MailStatus> { return (await load(db)).status; }
export async function mailConfigured(db: DB): Promise<boolean> {
  if (override !== undefined) return override !== null;
  return !!(await load(db)).config;
}
/** The developer support addresses saved on screen or in DEVELOPER_EMAIL (comma separated). */
export async function developerAddresses(db: DB): Promise<string[]> {
  const s = (await load(db)).status;
  const raw = s.source === "screen" ? s.config?.developerEmail ?? "" : process.env.DEVELOPER_EMAIL ?? "";
  return raw.split(",").map((e) => e.trim()).filter(Boolean);
}

function makeTransport(c: MailConfig) {
  return nodemailer.createTransport({
    host: c.host, port: c.port, secure: c.security === "ssl", requireTLS: c.security === "starttls",
    auth: c.user ? { user: c.user, pass: c.pass } : undefined,
    connectionTimeout: 15_000, greetingTimeout: 15_000, socketTimeout: 30_000,
  });
}

async function getTransport(db: DB): Promise<{ t: nodemailer.Transporter; from: string } | null> {
  if (override !== undefined) return override ? { t: override, from: "" } : null;
  const c = (await load(db)).config;
  if (!c) return null;
  const sig = JSON.stringify(c);
  if (transport?.sig !== sig) transport = { sig, t: makeTransport(c) };
  return { t: transport.t, from: c.from };
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** "Name <a@b.c>" or "a@b.c" */
const validFrom = (f: string) => EMAIL.test(f) || /^[^<>]+<[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+>$/.test(f);

export interface MailInput { host: string; port: string | number; security: string; user: string; pass: string; from: string; developerEmail: string }

/** Saves the SMTP settings from the screen. A blank password keeps the saved one. Throws a plain-language Error. */
export async function saveMailSettings(db: DB, input: MailInput, userId: number | null) {
  const host = input.host.trim().toLowerCase();
  const port = Number(input.port);
  const security = input.security === "ssl" ? "ssl" : input.security === "starttls" ? "starttls" : null;
  const user = input.user.trim();
  const from = input.from.trim();
  const developerEmail = input.developerEmail.split(",").map((e) => e.trim()).filter(Boolean).join(", ");
  if (!/^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/.test(host)) throw new Error("Enter the mail server name, for example smtp.hostinger.com.");
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Port must be a number such as 465 or 587.");
  if (!security) throw new Error("Choose how the connection is protected.");
  if (!from) throw new Error("Enter the From address, for example ComplyHub <no-reply@yourdomain.com>.");
  if (!validFrom(from)) throw new Error("The From address is not valid. Use name@domain.com or Name <name@domain.com>.");
  if (developerEmail && developerEmail.split(", ").some((e) => !EMAIL.test(e))) throw new Error("A developer email address is not valid.");
  const [old] = await db.select().from(platformSettings).where(eq(platformSettings.key, MAIL_KEY));
  const oldSealed = old ? (old.value as StoredMail).passSealed : null;
  let passSealed: string | null;
  if (input.pass) passSealed = seal(input.pass);
  else if (!user) passSealed = null;
  else if (oldSealed && open(oldSealed) !== null) passSealed = oldSealed;
  else throw new Error("Enter the password for the mail account.");
  const value: StoredMail = { host, port, security, user, passSealed, from, developerEmail };
  await db.insert(platformSettings).values({ key: MAIL_KEY, value, updatedBy: userId })
    .onConflictDoUpdate({ target: platformSettings.key, set: { value, updatedBy: userId, updatedAt: new Date() } });
  clearMailCache();
}

/** Removes the settings saved on screen; the server settings (if any) apply again. */
export async function clearMailSettings(db: DB) {
  await db.delete(platformSettings).where(eq(platformSettings.key, MAIL_KEY));
  clearMailCache();
}

/** Sends one email. Never throws: a failure is recorded and the page carries on. */
export async function sendMail(db: DB, m: Mail): Promise<"sent" | "failed" | "not-configured"> {
  return (await deliver(db, m)).status;
}

async function deliver(db: DB, m: Mail) {
  const tr = await getTransport(db);
  let status: "sent" | "failed" | "not-configured" = "not-configured";
  let error: string | null = null;
  if (tr) {
    try {
      await tr.t.sendMail({ from: tr.from || `${PRODUCT} <no-reply@localhost>`, to: m.to, subject: m.subject, text: m.text });
      status = "sent";
    } catch (e) {
      status = "failed";
      error = (e as Error).message.slice(0, 500);
    }
  }
  const body = m.secret && tr ? "(sign-in code, not kept)" : m.text;
  await db.insert(emailOutbox).values({ tenantId: m.tenantId ?? null, toAddress: m.to, subject: m.subject, body: body.slice(0, 20000), status, error });
  if (status === "not-configured" && process.env.NODE_ENV !== "test" && !process.env.VITEST) console.log(`[mail not configured] to ${m.to}: ${m.subject}`);
  return { status, error };
}

/** Sends a test email with the current settings and says what happened. */
export async function sendTestMail(db: DB, to: string) {
  if (!EMAIL.test(to.trim())) throw new Error("Enter a valid email address to send the test to.");
  return deliver(db, { to: to.trim(), subject: `${PRODUCT} test email`, text: `This is a test email from ${PRODUCT}.\n\nIf you can read this, email is set up correctly.\n` });
}
