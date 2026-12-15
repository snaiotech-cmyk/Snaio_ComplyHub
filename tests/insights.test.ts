/** Step 6: role dashboards. Pure helpers, then the numbers on Postgres (December 2026 payroll of the test pack). */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import type postgres from "postgres";
import * as schema from "@/lib/db/schema";
import type { DB } from "@/lib/db";
import { ageBand, attritionPct, buildAlerts, monthsBack, monthsEnding, wageMonth, type AlertFacts } from "@/lib/insights";
import { licenceDash, people, statutoryDash, strategy } from "@/lib/services/insights";
import { logGenerated } from "@/lib/services/statutory";
import { decemberCompany, freshDb, testUrl } from "./helpers/db";

const facts = (over: Partial<AlertFacts> = {}): AlertFacts => ({
  today: "2027-01-10", overdueTasks: [], belowMin: 0, minUnchecked: 0, missing: { uan: 0, esi: 0, bank: 0, aadhaar: 0 }, unverifiedRules: 0, unverifiedActs: 0,
  licence: { label: "Active", daysLeft: 200, canWrite: true }, clraLicenceTill: null, contracts: [], notApproved: [], limits: [], openBugs: 0, ...over,
});

describe("dashboard helpers", () => {
  it("lists the wage months before today", () => {
    expect(monthsBack("2027-02-10", 3)).toEqual([{ y: 2026, m: 11 }, { y: 2026, m: 12 }, { y: 2027, m: 1 }]);
    expect(monthsBack("2026-12-31", 12)[0]).toEqual({ y: 2025, m: 12 });
  });

  it("ends on the latest month with data when it was run early", () => {
    expect(monthsEnding({ y: 2026, m: 12 }, 2)).toEqual([{ y: 2026, m: 11 }, { y: 2026, m: 12 }]);
    expect(wageMonth("2026-12-15", { y: 2026, m: 12 })).toEqual({ y: 2026, m: 12 });
    expect(wageMonth("2026-12-15", { y: 2026, m: 9 })).toEqual({ y: 2026, m: 11 });
    expect(wageMonth("2026-01-05", null)).toEqual({ y: 2025, m: 12 });
  });

  it("puts ages in bands", () => {
    expect(ageBand("2003-01-11", "2027-01-10")).toBe("Under 25"); // 23, birthday tomorrow
    expect(ageBand("2002-01-10", "2027-01-10")).toBe("25-34");
    expect(ageBand("1970-06-01", "2027-01-10")).toBe("55 and above");
    expect(ageBand(null, "2027-01-10")).toBe("Not given");
    expect(ageBand("bad", "2027-01-10")).toBe("Not given");
  });

  it("works out attrition", () => {
    expect(attritionPct(6, 24)).toBe(25);
    expect(attritionPct(1, 3)).toBe(33.3);
    expect(attritionPct(5, 0)).toBe(0);
  });

  it("orders alerts urgent first and only raises real ones", () => {
    expect(buildAlerts(facts())).toEqual([]);
    const a = buildAlerts(facts({
      openBugs: 2, belowMin: 3, missing: { uan: 1, esi: 0, bank: 2, aadhaar: 0 }, clraLicenceTill: "2027-02-01",
      overdueTasks: [{ title: "Upload PF ECR", month: "Dec 2026", href: "/guide" }], limits: [{ label: "Sites", used: 6, max: 6 }, { label: "Employees", used: 10, max: 100 }],
      contracts: [{ name: "Acme", end: "2027-01-05" }], licence: { label: "Active", daysLeft: 5, canWrite: true },
    }));
    expect(a.map((x) => x.level)).toEqual([...a.map((x) => x.level)].sort((x, y) => ["bad", "warn", "info"].indexOf(x) - ["bad", "warn", "info"].indexOf(y)));
    expect(a[0].text).toBe("Overdue: Upload PF ECR (Dec 2026 wages)");
    const t = a.map((x) => x.text);
    expect(t).toContain("Your ComplyHub licence ends in 5 days");
    expect(t).toContain("CLRA contractor licence ends on 2027-02-01");
    expect(t).toContain("Client contract ended on 2027-01-05: Acme");
    expect(t).toContain("Sites: 6 of 6 used");
    expect(t.some((x) => x.startsWith("Employees"))).toBe(false);
    expect(a.find((x) => x.text.includes("bank"))?.level).toBe("bad");
    expect(a[a.length - 1].group).toBe("Support");
    expect(buildAlerts(facts({ licence: { label: "Expired", daysLeft: -3, canWrite: false } }))[0].text).toMatch(/read-only/);
  });
});

const d = testUrl ? describe : describe.skip;

d("dashboard numbers on Postgres", () => {
  let client: postgres.Sql;
  let db: DB;
  let tid: number;
  const today = "2027-01-10";

  beforeAll(async () => {
    ({ client, db } = await freshDb());
    tid = await decemberCompany(db);
  }, 120_000);
  afterAll(async () => { await client?.end(); });

  it("adds up the payroll trend, cost and cost split", async () => {
    const recs = await db.select().from(schema.payrollRecords).where(eq(schema.payrollRecords.tenantId, tid));
    expect((await strategy(db, tid, null, "2026-12-15")).series[11].heads).toBe(recs.length); // run early, in December
    const s = await strategy(db, tid, null, today);
    expect(s.series).toHaveLength(12);
    const dec = s.series[11];
    expect(dec.label).toBe("Dec '26");
    expect(dec.heads).toBe(recs.length);
    expect(dec.gross).toBeCloseTo(recs.reduce((t, r) => t + r.gross, 0), 2);
    expect(dec.cost).toBeCloseTo(recs.reduce((t, r) => t + r.gross + r.epfEmployer + r.esiEmployer + r.lwfEmployer, 0), 2);
    expect(s.last?.label).toBe("Dec 2026");
    const ctc = s.ctc.reduce((t, x) => t + x.value, 0);
    expect(Math.abs(ctc - dec.cost)).toBeLessThan(s.ctc.length + 1); // rounded per slice
    expect(s.bySite.reduce((t, x) => t + x.heads, 0)).toBe(recs.length);
    expect(s.attrition).toBeGreaterThanOrEqual(0);
  });

  it("keeps a site's numbers to that site", async () => {
    const [site] = await db.select().from(schema.sites).where(eq(schema.sites.tenantId, tid)).limit(1);
    const all = await people(db, tid, null, today);
    const one = await people(db, tid, [site.id], today);
    expect(one.total).toBeGreaterThan(0);
    expect(one.total).toBeLessThan(all.total);
    expect(one.bySite.map((x) => x.label)).toEqual([site.siteName]);
    expect(all.gender.reduce((t, g) => t + g.value, 0)).toBe(all.total);
    expect(all.ages.reduce((t, g) => t + g.value, 0)).toBe(all.total);
    expect(all.kyc.map((k) => k.label)).toEqual(["UAN", "ESI number", "Bank account / IFSC", "Aadhaar", "PAN"]);
    const s1 = await strategy(db, tid, [site.id], today);
    expect(s1.bySite).toHaveLength(1);
    expect((await people(db, tid, [], today)).total).toBe(0);
  });

  it("shows dues, filings and documents generated", async () => {
    const [p] = await db.select().from(schema.periods).where(eq(schema.periods.tenantId, tid)).limit(1);
    await logGenerated(db, { id: 1, name: "HR", tenantId: tid }, { docKey: "wage-register", title: "Register of wages", format: "pdf", periodIds: [p.id], query: {} });
    const s = await statutoryDash(db, tid, null, undefined, today);
    expect(s.month.label).toBe("Dec 2026");
    const recs = await db.select().from(schema.payrollRecords).where(eq(schema.payrollRecords.tenantId, tid));
    expect(s.dues.find((x) => x.label === "PF")!.value).toBe(Math.round(recs.reduce((t, r) => t + r.epfEmployee + r.epfEmployer, 0)));
    expect(s.filings.length).toBeGreaterThan(3);
    expect(s.generated).toEqual([{ label: "Register of wages", value: 1 }]);
    expect((await statutoryDash(db, tid, [-5], 99, today)).generatedTotal).toBe(0); // another site's Site HR
  });

  it("shows the plan's limits used", async () => {
    const l = await licenceDash(db, tid);
    expect(l.limits.find((x) => x.key === "employees")!.used).toBeGreaterThan(0);
    expect(l.plan).toBeTruthy();
  });
});
