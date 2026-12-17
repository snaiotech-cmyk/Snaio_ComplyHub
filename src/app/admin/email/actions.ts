"use server";
import { redirect } from "next/navigation";
import { audit, requireSuperAdmin } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { checkMailServer, clearMailSettings, saveMailSettings, sendTestMail } from "@/lib/services/mail";

const PATH = "/admin/email";
const go = (k: "ok" | "err", m: string) => redirect(`${PATH}?${k}=${encodeURIComponent(m)}`);
const f = (fd: FormData, k: string) => String(fd.get(k) ?? "");

export async function saveMailAction(fd: FormData) {
  const u = await requireSuperAdmin();
  try {
    await saveMailSettings(getDb(), { host: f(fd, "host"), port: f(fd, "port"), security: f(fd, "security"), user: f(fd, "user"), pass: f(fd, "pass"),
      from: f(fd, "from"), developerEmail: f(fd, "developerEmail") }, u.id);
  } catch (e) {
    go("err", (e as Error).message);
  }
  await audit({ id: u.id, tenantId: null }, "mail-settings", "platform_settings", undefined, `SMTP server ${f(fd, "host").trim()}:${f(fd, "port")}`);
  // sign in to the mail server now, so a wrong server or password shows at once
  const c = await checkMailServer(getDb());
  if (!c.ok) go("err", `Saved, but the mail server did not accept the settings. ${hint(c.error)}(${c.error})`);
  go("ok", "Saved, and the mail server accepted the user name and password. Send a test email below to be sure.");
}

export async function clearMailAction() {
  const u = await requireSuperAdmin();
  await clearMailSettings(getDb());
  await audit({ id: u.id, tenantId: null }, "mail-settings-clear", "platform_settings");
  go("ok", "Email settings removed.");
}

export async function testMailAction(fd: FormData) {
  await requireSuperAdmin();
  let r: Awaited<ReturnType<typeof sendTestMail>>;
  try {
    r = await sendTestMail(getDb(), f(fd, "to"));
  } catch (e) {
    return go("err", (e as Error).message);
  }
  if (r.status === "sent") go("ok", `Test email sent to ${f(fd, "to").trim()}. Check that inbox (and its spam folder).`);
  if (r.status === "not-configured") go("err", "Email is not set up yet: save the settings first.");
  go("err", `The test email failed. ${hint(r.error ?? "")}(${r.error ?? "unknown error"})`);
}

/** A plain-language reading of the usual SMTP errors. */
function hint(e: string) {
  if (/ECONNREFUSED|ENOTFOUND|EAI_AGAIN/i.test(e)) return "The mail server could not be reached: check the server name and port. ";
  if (/ETIMEDOUT|timeout|ESOCKET|wrong version number/i.test(e)) return "No answer from the mail server: check the server name, the port and the Security choice (465 = SSL / TLS, 587 = STARTTLS). ";
  if (/EAUTH|535|534|Invalid login|Username and Password|Application-specific/i.test(e)) return "The user name or password was refused. For Gmail, turn on 2-Step Verification and use a 16-letter App password, not your normal password. ";
  if (/550|553|sender|From/i.test(e)) return "The mail server refused the From address: use an address of that mailbox or domain. ";
  return "";
}
