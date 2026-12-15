/**
 * Email. Every email is written to email_outbox with what happened to it.
 * Sending needs SMTP settings (SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, MAIL_FROM). Without them nothing is
 * sent and the outbox row says "not-configured", so a local copy works without a mail server.
 */
import nodemailer from "nodemailer";
import type { DB } from "../db";
import { emailOutbox } from "../db/schema";
import { PRODUCT } from "../format";

export interface Mail { to: string; subject: string; text: string; tenantId?: number | null; /** a sign-in code: not kept in the outbox once real email is set up */ secret?: boolean }

let transport: nodemailer.Transporter | null | undefined;
export const mailConfigured = () => !!process.env.SMTP_HOST;

function getTransport() {
  if (transport !== undefined) return transport;
  if (!mailConfigured()) return (transport = null);
  const port = Number(process.env.SMTP_PORT || 587);
  transport = nodemailer.createTransport({
    host: process.env.SMTP_HOST, port, secure: port === 465,
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS ?? "" } : undefined,
  });
  return transport;
}

/** For tests: swap the transport (null = not configured). */
export function setMailTransport(t: nodemailer.Transporter | null | undefined) { transport = t; }

/** Sends one email. Never throws: a failure is recorded and the page carries on. */
export async function sendMail(db: DB, m: Mail): Promise<"sent" | "failed" | "not-configured"> {
  const t = getTransport();
  let status: "sent" | "failed" | "not-configured" = "not-configured";
  let error: string | null = null;
  if (t) {
    try {
      await t.sendMail({ from: process.env.MAIL_FROM || `${PRODUCT} <no-reply@localhost>`, to: m.to, subject: m.subject, text: m.text });
      status = "sent";
    } catch (e) {
      status = "failed";
      error = (e as Error).message.slice(0, 500);
    }
  }
  const body = m.secret && t ? "(sign-in code, not kept)" : m.text;
  await db.insert(emailOutbox).values({ tenantId: m.tenantId ?? null, toAddress: m.to, subject: m.subject, body: body.slice(0, 20000), status, error });
  if (status === "not-configured" && process.env.NODE_ENV !== "test" && !process.env.VITEST) console.log(`[mail not configured] to ${m.to}: ${m.subject}`);
  return status;
}
