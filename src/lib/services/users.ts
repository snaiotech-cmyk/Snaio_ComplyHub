import { and, eq, inArray, sql } from "drizzle-orm";
import type { DB } from "@/lib/db";
import { divisions, divisionSites, employees, sessions, sites, users, userSites } from "@/lib/db/schema";
import { countsAsLogin, limitForRole } from "@/lib/plans";
import { canManageUser, creatableRoles, type CompanyRole, isCompanyAdmin } from "@/lib/roles";
import { assertLimit } from "./plans";
import { UserError } from "./monthly";

/** The person doing the change: their role, plan features and the sites they may see (null = all). */
export interface Actor { id: number; tenantId: number; role: string; features: string[]; allowedSiteIds: number[] | null }

export interface UserRow {
  id: number; name: string; email: string; role: string; active: boolean; lastLoginAt: Date | null;
  divisionId: number | null; divisionName: string | null; siteIds: number[]; manageable: boolean;
}

/** Sites a user works on: own sites for a Site HR, the division's sites for a Division Manager, [] for others. */
async function sitesOf(db: DB, tenantId: number, rows: { id: number; role: string; divisionId: number | null }[]) {
  const ids = rows.map((r) => r.id);
  const own = ids.length ? await db.select({ u: userSites.userId, s: userSites.siteId }).from(userSites).where(and(eq(userSites.tenantId, tenantId), inArray(userSites.userId, ids))) : [];
  const div = await db.select({ d: divisionSites.divisionId, s: divisionSites.siteId }).from(divisionSites).where(eq(divisionSites.tenantId, tenantId));
  const out = new Map<number, number[]>();
  for (const r of rows) {
    if (r.role === "sitehr") out.set(r.id, own.filter((x) => x.u === r.id).map((x) => x.s));
    else if (r.role === "division") out.set(r.id, div.filter((x) => x.d === r.divisionId).map((x) => x.s));
    else out.set(r.id, []);
  }
  return out;
}

/**
 * The users an actor sees: the Owner, Admins and head office see everyone, a Division Manager sees themself
 * and the Site HRs of their sites, a Site HR sees only themself.
 */
export async function listUsers(db: DB, a: Actor): Promise<UserRow[]> {
  const rows = await db.select({ u: users, dn: divisions.name }).from(users).leftJoin(divisions, eq(divisions.id, users.divisionId))
    .where(eq(users.tenantId, a.tenantId)).orderBy(users.name);
  const map = await sitesOf(db, a.tenantId, rows.map((r) => r.u));
  const actor = { id: a.id, role: a.role, siteIds: a.allowedSiteIds };
  const all = rows.map(({ u, dn }) => {
    const siteIds = map.get(u.id) ?? [];
    return {
      id: u.id, name: u.name, email: u.email, role: u.role, active: u.active, lastLoginAt: u.lastLoginAt,
      divisionId: u.divisionId, divisionName: dn ?? null, siteIds, manageable: canManageUser(actor, { id: u.id, role: u.role, siteIds }),
    };
  });
  if (a.role === "division") return all.filter((x) => x.id === a.id || x.manageable);
  if (a.role === "sitehr") return all.filter((x) => x.id === a.id);
  return all;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Checks the site list for a Site HR: at least one, all of this company, all inside the actor's sites. */
async function cleanSites(db: DB, a: Actor, raw: number[]) {
  const want = [...new Set(raw.filter((n) => Number.isInteger(n) && n > 0))];
  if (!want.length) throw new UserError("Tick at least one site for a Site HR.");
  const found = await db.select({ id: sites.id }).from(sites).where(and(eq(sites.tenantId, a.tenantId), inArray(sites.id, want)));
  if (found.length !== want.length) throw new UserError("One of the sites was not found.");
  if (a.allowedSiteIds && want.some((s) => !a.allowedSiteIds!.includes(s))) throw new UserError("You can only give a Site HR your own sites.");
  return want;
}

async function cleanDivision(db: DB, tenantId: number, divisionId: number | null) {
  if (!divisionId) throw new UserError("Pick the division this manager looks after.");
  const [d] = await db.select({ id: divisions.id }).from(divisions).where(and(eq(divisions.tenantId, tenantId), eq(divisions.id, divisionId)));
  if (!d) throw new UserError("That division was not found.");
  return d.id;
}

export interface NewUser { name: string; email: string; role: string; passwordHash: string; siteIds?: number[]; divisionId?: number | null; employeeCode?: string | null }

/** The active worker an employee portal login belongs to (one login per worker). */
async function cleanEmployee(db: DB, tenantId: number, code: string | null | undefined) {
  const c = (code ?? "").trim();
  if (!c) throw new UserError("Enter the Employee ID this portal login belongs to.");
  const [e] = await db.select({ id: employees.id, status: employees.status }).from(employees)
    .where(and(eq(employees.tenantId, tenantId), sql`lower(${employees.employeeCode}) = ${c.toLowerCase()}`));
  if (!e) throw new UserError(`No employee with ID ${c}.`);
  if (e.status !== "Active") throw new UserError(`Employee ${c} has left; only active employees get a portal login.`);
  const [taken] = await db.select({ id: users.id }).from(users).where(and(eq(users.tenantId, tenantId), eq(users.employeeId, e.id)));
  if (taken) throw new UserError(`Employee ${c} already has a portal login.`);
  return e.id;
}

/** Adds a login. Email is the unique login across the whole platform. */
export async function addUser(db: DB, a: Actor, n: NewUser) {
  const email = n.email.trim().toLowerCase();
  const name = n.name.trim();
  if (!EMAIL.test(email) || !name) throw new UserError("Enter a name and a valid email.");
  const allowed = creatableRoles(a.role, a.features);
  if (!allowed.includes(n.role as CompanyRole)) throw new UserError(allowed.length ? "Your role cannot create that kind of user." : "Your role cannot add users.");
  const [ex] = await db.select({ id: users.id }).from(users).where(sql`lower(${users.email}) = ${email}`);
  if (ex) throw new UserError("That email already has an account.");
  const siteIds = n.role === "sitehr" ? await cleanSites(db, a, n.siteIds ?? []) : [];
  const divisionId = n.role === "division" ? await cleanDivision(db, a.tenantId, n.divisionId ?? null) : null;
  const employeeId = n.role === "employee" ? await cleanEmployee(db, a.tenantId, n.employeeCode) : null;
  if (countsAsLogin(n.role)) await assertLimit(db, a.tenantId, limitForRole(n.role));
  return db.transaction(async (tx) => {
    const [row] = await tx.insert(users).values({ tenantId: a.tenantId, email, name, role: n.role, divisionId, employeeId, passwordHash: n.passwordHash }).returning({ id: users.id });
    if (siteIds.length) await tx.insert(userSites).values(siteIds.map((s) => ({ tenantId: a.tenantId, userId: row.id, siteId: s })));
    return row.id;
  });
}

async function target(db: DB, a: Actor, id: number) {
  const [t] = await db.select().from(users).where(and(eq(users.tenantId, a.tenantId), eq(users.id, id)));
  if (!t) throw new UserError("User not found.");
  const siteIds = (await sitesOf(db, a.tenantId, [t])).get(t.id) ?? [];
  if (!canManageUser({ id: a.id, role: a.role, siteIds: a.allowedSiteIds }, { id: t.id, role: t.role, siteIds })) {
    throw new UserError(t.id === a.id ? "You cannot change your own login here." : "Only someone above this user can change them.");
  }
  return t;
}

/** Turns a login off (ends its sessions) or back on (counts against the user limit again). */
export async function toggleUser(db: DB, a: Actor, id: number) {
  const t = await target(db, a, id);
  if (!t.active) await assertLimit(db, a.tenantId, limitForRole(t.role));
  await db.update(users).set({ active: !t.active }).where(eq(users.id, id));
  if (t.active) await db.delete(sessions).where(eq(sessions.userId, id));
  return { email: t.email, active: !t.active };
}

/** Changes the sites of a Site HR, or the division of a Division Manager. */
export async function setUserScope(db: DB, a: Actor, id: number, s: { siteIds?: number[]; divisionId?: number | null }) {
  const t = await target(db, a, id);
  if (t.role === "sitehr") {
    const want = await cleanSites(db, a, s.siteIds ?? []);
    await db.transaction(async (tx) => {
      await tx.delete(userSites).where(and(eq(userSites.tenantId, a.tenantId), eq(userSites.userId, id)));
      await tx.insert(userSites).values(want.map((x) => ({ tenantId: a.tenantId, userId: id, siteId: x })));
    });
  } else if (t.role === "division") {
    if (!isCompanyAdmin(a.role)) throw new UserError("Only the Owner or an Admin changes a manager's division.");
    await db.update(users).set({ divisionId: await cleanDivision(db, a.tenantId, s.divisionId ?? null) }).where(eq(users.id, id));
  } else throw new UserError("This user sees every site; there is nothing to assign.");
  await db.delete(sessions).where(eq(sessions.userId, id));
  return t.email;
}

// ---------------------------------------------------------------- divisions

export async function listDivisions(db: DB, tenantId: number) {
  const ds = await db.select().from(divisions).where(eq(divisions.tenantId, tenantId)).orderBy(divisions.name);
  const links = await db.select().from(divisionSites).where(eq(divisionSites.tenantId, tenantId));
  const mgrs = await db.select({ id: users.id, name: users.name, d: users.divisionId }).from(users).where(and(eq(users.tenantId, tenantId), eq(users.role, "division")));
  return ds.map((d) => ({ ...d, siteIds: links.filter((l) => l.divisionId === d.id).map((l) => l.siteId), managers: mgrs.filter((m) => m.d === d.id).map((m) => m.name) }));
}

/** Creates or updates a division and its sites. A site belongs to one division at most. */
export async function saveDivision(db: DB, tenantId: number, d: { id?: number; name: string; siteIds: number[] }) {
  const name = d.name.trim();
  if (!name) throw new UserError("Give the division a name.");
  const want = [...new Set(d.siteIds.filter((n) => Number.isInteger(n) && n > 0))];
  if (want.length) {
    const found = await db.select({ id: sites.id }).from(sites).where(and(eq(sites.tenantId, tenantId), inArray(sites.id, want)));
    if (found.length !== want.length) throw new UserError("One of the sites was not found.");
    const taken = await db.select({ s: divisionSites.siteId, n: divisions.name }).from(divisionSites).innerJoin(divisions, eq(divisions.id, divisionSites.divisionId))
      .where(and(eq(divisionSites.tenantId, tenantId), inArray(divisionSites.siteId, want), d.id ? sql`${divisionSites.divisionId} <> ${d.id}` : undefined));
    if (taken.length) throw new UserError(`A site is already in the division "${taken[0].n}". Take it out there first.`);
  }
  const [dup] = await db.select({ id: divisions.id }).from(divisions).where(and(eq(divisions.tenantId, tenantId), sql`lower(${divisions.name}) = ${name.toLowerCase()}`, d.id ? sql`${divisions.id} <> ${d.id}` : undefined));
  if (dup) throw new UserError("Another division has that name.");
  return db.transaction(async (tx) => {
    let id = d.id;
    if (id) {
      const [ex] = await tx.select({ id: divisions.id }).from(divisions).where(and(eq(divisions.tenantId, tenantId), eq(divisions.id, id)));
      if (!ex) throw new UserError("Division not found.");
      await tx.update(divisions).set({ name }).where(eq(divisions.id, id));
      await tx.delete(divisionSites).where(eq(divisionSites.divisionId, id));
    } else {
      [{ id }] = await tx.insert(divisions).values({ tenantId, name }).returning({ id: divisions.id });
    }
    if (want.length) await tx.insert(divisionSites).values(want.map((s) => ({ tenantId, divisionId: id!, siteId: s })));
    return id!;
  });
}

/** Deletes a division that no manager looks after. */
export async function deleteDivision(db: DB, tenantId: number, id: number) {
  const [m] = await db.select({ id: users.id }).from(users).where(and(eq(users.tenantId, tenantId), eq(users.divisionId, id)));
  if (m) throw new UserError("A Division Manager still looks after this division. Move them first.");
  await db.delete(divisions).where(and(eq(divisions.tenantId, tenantId), eq(divisions.id, id)));
}

// ---------------------------------------------------------------- ownership

/**
 * The Owner hands the company over to one of its active Admins: they become the Owner and the old Owner becomes
 * an Admin. Both sign in again.
 */
export async function transferOwnership(db: DB, a: Actor, toId: number) {
  if (a.role !== "owner") throw new UserError("Only the Owner can hand over ownership.");
  const [t] = await db.select().from(users).where(and(eq(users.tenantId, a.tenantId), eq(users.id, toId)));
  if (!t || t.id === a.id) throw new UserError("Pick one of your Admins.");
  if (t.role !== "admin" || !t.active) throw new UserError("Ownership goes to an active Admin. Add them as an Admin first.");
  await db.transaction(async (tx) => {
    await tx.update(users).set({ role: "admin" }).where(eq(users.id, a.id));
    await tx.update(users).set({ role: "owner" }).where(eq(users.id, t.id));
    await tx.delete(sessions).where(inArray(sessions.userId, [a.id, t.id]));
  });
  return t.email;
}
