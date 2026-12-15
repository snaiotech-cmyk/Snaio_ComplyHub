/** Letterhead logo: PNG or JPEG up to 500 KB, stored in the database (no file storage needed). */
import { eq } from "drizzle-orm";
import type { DB } from "../db";
import { companyLogos, companyProfile } from "../db/schema";
import { UserError } from "./monthly";

export const LOGO_MAX_BYTES = 500 * 1024;

/** Checks the file really is a PNG or JPEG (by its first bytes, not its name). */
export function logoMime(bytes: Uint8Array): "image/png" | "image/jpeg" | null {
  if (bytes.length > 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return "image/png";
  if (bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  return null;
}

/** Saves a new logo and points the company at it. Old logos are kept, so locked months still print theirs. */
export async function saveLogo(db: DB, tenantId: number, bytes: Uint8Array) {
  if (!bytes.length) throw new UserError("Choose a logo file.");
  if (bytes.length > LOGO_MAX_BYTES) throw new UserError("The logo is larger than 500 KB. Save it smaller and try again.");
  const mime = logoMime(bytes);
  if (!mime) throw new UserError("The logo must be a PNG or JPEG image.");
  const [logo] = await db.insert(companyLogos).values({ tenantId, mime, data: Buffer.from(bytes).toString("base64") }).returning({ id: companyLogos.id });
  await db.update(companyProfile).set({ logoId: logo.id, updatedAt: new Date() }).where(eq(companyProfile.tenantId, tenantId));
  return logo.id;
}

export async function removeLogo(db: DB, tenantId: number) {
  await db.update(companyProfile).set({ logoId: null, updatedAt: new Date() }).where(eq(companyProfile.tenantId, tenantId));
}
