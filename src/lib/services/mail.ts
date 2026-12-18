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

/** How the connection is protected: "ssl" = TLS (465), "starttls" = STARTTLS (587), "https" = HTTPS API (443). */
export type MailSecurity = "ssl" | "starttls" | "https";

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
  const security: MailSecurity = port === 443 || host in HTTPS_APIS ? "https" : port === 465 ? "ssl" : "starttls";
  return { host, port, security, user: process.env.SMTP_USER ?? "", pass: process.env.SMTP_PASS ?? "",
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
    connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 20_000,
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
  const security = input.security === "ssl" ? "ssl" : input.security === "starttls" ? "starttls" : input.security === "https" ? "https" : null;
  const user = input.user.trim();
  const from = input.from.trim();
  const developerEmail = input.developerEmail.split(",").map((e) => e.trim()).filter(Boolean).join(", ");
  if (!/^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/.test(host)) throw new Error("Enter the mail server name, for example smtp.hostinger.com.");
  const fromAddr = (from.match(/<([^>]+)>/)?.[1] ?? from).trim().toLowerCase();
  const p = mailProblem({ host, user, fromAddr });
  if (p) throw new Error(p);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Port must be a number such as 465 or 587.");
  if (!security) throw new Error("Choose how the connection is protected.");
  if (security === "https" && !(host in HTTPS_APIS)) throw new Error("HTTPS API only supports Resend (api.resend.com) or Brevo (api.brevo.com).");
  if (!from) throw new Error("Enter the From address, for example ComplyHub <no-reply@yourdomain.com>.");
  if (!validFrom(from)) throw new Error("The From address is not valid. Use name@domain.com or Name <name@domain.com>.");
  if (developerEmail && developerEmail.split(", ").some((e) => !EMAIL.test(e))) throw new Error("A developer email address is not valid.");
  const [old] = await db.select().from(platformSettings).where(eq(platformSettings.key, MAIL_KEY));
  const oldSealed = old ? (old.value as StoredMail).passSealed : null;
  let passSealed: string | null;
  // Google shows an App password in four groups ("abcd efgh ijkl mnop"); the spaces are not part of it
  const pass = /(^|\.)(gmail|googlemail)\.com$|smtp\.gmail\.com$/.test(host) ? input.pass.replace(/\s+/g, "") : input.pass.trim();
  if (pass) passSealed = seal(pass);
  else if (oldSealed && open(oldSealed) !== null) passSealed = oldSealed;
  else if (security !== "https" && !user) passSealed = null;
  else throw new Error(security === "https" ? "Enter the API key for the email provider." : "Enter the password for the mail account.");
  const value: StoredMail = { host, port, security, user, passSealed, from, developerEmail };
  await db.insert(platformSettings).values({ key: MAIL_KEY, value, updatedBy: userId })
    .onConflictDoUpdate({ target: platformSettings.key, set: { value, updatedBy: userId, updatedAt: new Date() } });
  clearMailCache();
}

/** Mail providers the form offers; picking one fills in the server, port and security. */
export const MAIL_PROVIDERS = [
  { key: "resend", name: "Resend (HTTPS API — works on Railway)", host: "api.resend.com", port: 443, security: "https" as MailSecurity, note: "Uses HTTPS port 443 instead of SMTP (works on Railway Free/Trial). Create a free API key at resend.com/api-keys and paste it as the API key. For quick testing without a domain, set From to ComplyHub <onboarding@resend.dev> (sends to your Resend signup email)." },
  { key: "brevo", name: "Brevo (HTTPS API — works on Railway)", host: "api.brevo.com", port: 443, security: "https" as MailSecurity, note: "Uses HTTPS port 443 instead of SMTP (works on Railway Free/Trial). Create a free Brevo account, verify your Gmail/sender under Senders, and paste your v3 API key as the API key." },
  { key: "gmail", name: "Gmail / Google Workspace", host: "smtp.gmail.com", port: 465, security: "ssl" as MailSecurity, note: "User = your Gmail address. Password = a 16-letter App password (Google Account > Security > 2-Step Verification > App passwords). From = the same Gmail address." },
  { key: "hostinger", name: "Hostinger mail", host: "smtp.hostinger.com", port: 465, security: "ssl" as MailSecurity, note: "User and From = the full mailbox address, password = the mailbox password." },
  { key: "zoho-in", name: "Zoho Mail (India)", host: "smtp.zoho.in", port: 465, security: "ssl" as MailSecurity, note: "User and From = the Zoho address. With 2-factor sign-in, use an app-specific password." },
  { key: "zoho", name: "Zoho Mail (outside India)", host: "smtp.zoho.com", port: 465, security: "ssl" as MailSecurity, note: "User and From = the Zoho address." },
  { key: "office365", name: "Microsoft 365 / Outlook", host: "smtp.office365.com", port: 587, security: "starttls" as MailSecurity, note: "SMTP sending (SMTP AUTH) must be allowed for the mailbox in Microsoft 365." },
  { key: "ses", name: "Amazon SES (Mumbai)", host: "email-smtp.ap-south-1.amazonaws.com", port: 587, security: "starttls" as MailSecurity, note: "Use the SES SMTP user and password; From must be a verified address." },
];

const WEBSITES: Record<string, string> = { "google.com": "smtp.gmail.com", "gmail.com": "smtp.gmail.com", "hostinger.com": "smtp.hostinger.com", "hostinger.in": "smtp.hostinger.com",
  "zoho.com": "smtp.zoho.com", "zoho.in": "smtp.zoho.in", "outlook.com": "smtp.office365.com", "office.com": "smtp.office365.com", "microsoft.com": "smtp.office365.com", "yahoo.com": "smtp.mail.yahoo.com" };

/** The usual set-up mistakes, in plain words (null = looks right). */
export function mailProblem(c: { host: string; user: string; fromAddr: string }): string | null {
  const h = c.host.replace(/^www\./, "");
  if (WEBSITES[h]) return `${c.host} is a website, not a mail server. Use ${WEBSITES[h]}.`;
  if (/yourdomain\.com$/.test(c.fromAddr)) return "The From address is still the example. Enter the address the emails come from.";
  const gmailUser = /@(gmail|googlemail)\.com$/i.test(c.user);
  if (gmailUser && h !== "smtp.gmail.com" && !(h in HTTPS_APIS)) return "For a Gmail address the mail server is smtp.gmail.com (port 465, SSL / TLS).";
  return null;
}

/** Splits "Name <a@b.c>" or "a@b.c" into sender name + email. */
export function splitFrom(from: string): { name?: string; email: string } {
  const m = from.match(/^([^<>]+)<([^<>]+)>$/);
  if (m) return { name: m[1].trim(), email: m[2].trim() };
  return { email: from.trim() };
}

interface HttpsApiSpec {
  verifyUrl: string;
  sendUrl: string;
  headers: (apiKey: string) => Record<string, string>;
  allowRestrictedKey?: boolean;
  body: (from: string, m: Mail) => Record<string, unknown>;
}

const HTTPS_APIS: Record<string, HttpsApiSpec> = {
  "api.resend.com": {
    verifyUrl: "https://api.resend.com/domains",
    sendUrl: "https://api.resend.com/emails",
    headers: (k) => ({ Authorization: `Bearer ${k}`, "Content-Type": "application/json" }),
    allowRestrictedKey: true,
    body: (from, m) => ({ from, to: [m.to], subject: m.subject, text: m.text }),
  },
  "api.brevo.com": {
    verifyUrl: "https://api.brevo.com/v3/account",
    sendUrl: "https://api.brevo.com/v3/smtp/email",
    headers: (k) => ({ "api-key": k, "Content-Type": "application/json" }),
    body: (from, m) => {
      const s = splitFrom(from);
      return { sender: s.name ? { name: s.name, email: s.email } : { email: s.email }, to: [{ email: m.to }], subject: m.subject, textContent: m.text };
    },
  },
};

function apiErrorMessage(status: number, raw: string): string {
  try {
    const j = JSON.parse(raw) as { message?: string; error?: string };
    if (j.message) return `HTTP ${status}: ${j.message}`;
    if (j.error) return `HTTP ${status}: ${j.error}`;
  } catch { /* non-JSON */ }
  return `HTTP ${status}${raw ? `: ${raw.slice(0, 200)}` : ""}`;
}

/** Verifies an HTTPS email API key without sending a message. */
export async function verifyHttpsMail(c: MailConfig): Promise<void> {
  const spec = HTTPS_APIS[c.host];
  if (!spec) throw new Error(`Unsupported HTTPS email host: ${c.host}`);
  const res = await fetch(spec.verifyUrl, { headers: spec.headers(c.pass), signal: AbortSignal.timeout(10_000) });
  if (res.ok) return;
  const raw = await res.text();
  if (spec.allowRestrictedKey && (res.status === 401 || res.status === 403) && raw.includes("restricted_api_key")) return;
  throw new Error(apiErrorMessage(res.status, raw));
}

/** Sends one email via an HTTPS email API (port 443). */
export async function sendHttpsMail(c: MailConfig, from: string, m: Mail): Promise<void> {
  const spec = HTTPS_APIS[c.host];
  if (!spec) throw new Error(`Unsupported HTTPS email host: ${c.host}`);
  const res = await fetch(spec.sendUrl, {
    method: "POST",
    headers: spec.headers(c.pass),
    body: JSON.stringify(spec.body(from, m)),
    signal: AbortSignal.timeout(15_000),
  });
  if (res.ok) return;
  throw new Error(apiErrorMessage(res.status, await res.text()));
}

/** Signs in to the mail server with the saved settings without sending anything. */
export async function checkMailServer(db: DB): Promise<{ ok: true } | { ok: false; error: string }> {
  clearMailCache();
  const c = (await load(db)).config;
  if (!c) return { ok: false, error: "Email is not set up." };
  try {
    if (c.security === "https") await verifyHttpsMail(c);
    else await makeTransport(c).verify();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message.slice(0, 300) };
  }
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
  const c = override === undefined ? (await load(db)).config : null;
  const tr = c?.security === "https" ? null : await getTransport(db);
  let status: "sent" | "failed" | "not-configured" = "not-configured";
  let error: string | null = null;
  if (c?.security === "https") {
    try {
      await sendHttpsMail(c, c.from || `${PRODUCT} <no-reply@localhost>`, m);
      status = "sent";
    } catch (e) {
      status = "failed";
      error = (e as Error).message.slice(0, 500);
    }
  } else if (tr) {
    try {
      await tr.t.sendMail({ from: tr.from || `${PRODUCT} <no-reply@localhost>`, to: m.to, subject: m.subject, text: m.text });
      status = "sent";
    } catch (e) {
      status = "failed";
      error = (e as Error).message.slice(0, 500);
    }
  }
  // a sign-in code is hidden only once it was really delivered; if sending failed the Developer Admin must be able to pass it on
  const body = m.secret && status === "sent" ? "(sign-in code, not kept)" : m.text;
  await db.insert(emailOutbox).values({ tenantId: m.tenantId ?? null, toAddress: m.to, subject: m.subject, body: body.slice(0, 20000), status, error });
  if (status === "not-configured" && process.env.NODE_ENV !== "test" && !process.env.VITEST) console.log(`[mail not configured] to ${m.to}: ${m.subject}`);
  return { status, error };
}

/** Sends a test email with the current settings and says what happened. */
export async function sendTestMail(db: DB, to: string) {
  if (!EMAIL.test(to.trim())) throw new Error("Enter a valid email address to send the test to.");
  return deliver(db, { to: to.trim(), subject: `${PRODUCT} test email`, text: `This is a test email from ${PRODUCT}.\n\nIf you can read this, email is set up correctly.\n` });
}
