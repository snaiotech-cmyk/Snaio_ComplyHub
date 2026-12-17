/**
 * Encrypts small secrets (such as the SMTP password) before they are stored in the database.
 * AES-256-GCM. The key comes from APP_SECRET, or from DATABASE_URL when APP_SECRET is not set, so a copy of the
 * database alone does not reveal the secret. If the key changes, open() returns null and the secret must be entered again.
 */
import crypto from "node:crypto";

function key() {
  const base = process.env.APP_SECRET || process.env.DATABASE_URL || "";
  if (!base) throw new Error("Set APP_SECRET (or DATABASE_URL) before saving secrets.");
  return crypto.createHash("sha256").update(`complyhub-secret-box:${base}`).digest();
}

export function seal(plain: string): string {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", key(), iv);
  const data = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return ["v1", iv.toString("base64url"), c.getAuthTag().toString("base64url"), data.toString("base64url")].join(":");
}

/** The secret, or null when it was sealed with another key or is damaged. */
export function open(sealed: string): string | null {
  const [v, iv, tag, data] = sealed.split(":");
  if (v !== "v1" || !iv || !tag || data === undefined) return null;
  try {
    const d = crypto.createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64url"));
    d.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([d.update(Buffer.from(data, "base64url")), d.final()]).toString("utf8");
  } catch {
    return null;
  }
}
