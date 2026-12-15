/** Pure helpers for the role dashboards: months, age bands, attrition and the alert list. */

export interface YM { y: number; m: number }

/** The n wage months before `today`'s month, oldest first (the current month is not a wage month yet). */
export function monthsBack(today: string, n: number): YM[] {
  let y = Number(today.slice(0, 4)), m = Number(today.slice(5, 7));
  const out: YM[] = [];
  for (let i = 0; i < n; i++) {
    m -= 1;
    if (m === 0) { m = 12; y -= 1; }
    out.unshift({ y, m });
  }
  return out;
}

/** n months ending with `end`, oldest first. */
export function monthsEnding(end: YM, n: number): YM[] {
  const next = end.m === 12 ? `${end.y + 1}-01-01` : `${end.y}-${String(end.m + 1).padStart(2, "0")}-01`;
  return monthsBack(next, n);
}

/** The wage month a dashboard shows: last month, or a later month that already has data (a month run early). */
export function wageMonth(today: string, latestWithData?: YM | null): YM {
  const [last] = monthsBack(today, 1);
  return latestWithData && latestWithData.y * 100 + latestWithData.m > last.y * 100 + last.m ? latestWithData : last;
}

export const AGE_BANDS = ["Under 25", "25-34", "35-44", "45-54", "55 and above", "Not given"] as const;

export function ageBand(dob: string | null | undefined, today: string): (typeof AGE_BANDS)[number] {
  if (!dob || !/^\d{4}-\d{2}-\d{2}/.test(dob)) return "Not given";
  let age = Number(today.slice(0, 4)) - Number(dob.slice(0, 4));
  if (today.slice(5, 10) < dob.slice(5, 10)) age -= 1;
  if (age < 0 || age > 100) return "Not given";
  return age < 25 ? "Under 25" : age < 35 ? "25-34" : age < 45 ? "35-44" : age < 55 ? "45-54" : "55 and above";
}

/** Leavers in the period as a % of the average headcount (0 when there is no headcount). */
export function attritionPct(leavers: number, avgHeads: number) {
  return avgHeads > 0 ? Math.round((leavers / avgHeads) * 1000) / 10 : 0;
}

export interface Alert { level: "bad" | "warn" | "info"; text: string; href: string; count?: number; group: string }

export interface AlertFacts {
  today: string;
  overdueTasks: { title: string; month: string; href: string }[];
  belowMin: number; minUnchecked: number;
  missing: { uan: number; esi: number; bank: number; aadhaar: number };
  unverifiedRules: number; unverifiedActs: number;
  licence: { label: string; daysLeft: number | null; canWrite: boolean };
  clraLicenceTill: string | null;
  contracts: { name: string; end: string }[];
  notApproved: { label: string; href: string }[];
  limits: { label: string; used: number; max: number }[];
  openBugs: number;
}

const days = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86400000);

/** Everything that needs attention, most serious first. */
export function buildAlerts(f: AlertFacts): Alert[] {
  const a: Alert[] = [];
  for (const t of f.overdueTasks) a.push({ level: "bad", group: "Filings", text: `Overdue: ${t.title} (${t.month} wages)`, href: t.href });
  if (f.belowMin) a.push({ level: "bad", group: "Minimum wages", text: "Workers paid below the minimum wage", href: "/r/placements", count: f.belowMin });
  if (f.minUnchecked) a.push({ level: "warn", group: "Minimum wages", text: "Placements with no minimum wage row to check against", href: "/r/minimum-wages", count: f.minUnchecked });
  if (!f.licence.canWrite) a.push({ level: "bad", group: "Licence", text: `Your licence has ended (${f.licence.label}): data is read-only`, href: "/settings/licence" });
  else if (f.licence.daysLeft != null && f.licence.daysLeft <= 30) a.push({ level: f.licence.daysLeft <= 7 ? "bad" : "warn", group: "Licence", text: `Your ComplyHub licence ends in ${f.licence.daysLeft} days`, href: "/settings/licence" });
  if (f.clraLicenceTill) {
    const left = days(f.today, f.clraLicenceTill);
    if (left < 0) a.push({ level: "bad", group: "Licence", text: `CLRA contractor licence expired on ${f.clraLicenceTill}`, href: "/settings/company" });
    else if (left <= 60) a.push({ level: left <= 15 ? "bad" : "warn", group: "Licence", text: `CLRA contractor licence ends on ${f.clraLicenceTill}`, href: "/settings/company" });
  }
  for (const c of f.contracts) {
    const left = days(f.today, c.end);
    a.push({ level: left < 0 ? "bad" : left <= 30 ? "warn" : "info", group: "Contracts", text: `Client contract ${left < 0 ? "ended" : "ends"} on ${c.end}: ${c.name}`, href: "/r/clients" });
  }
  for (const l of f.limits) if (l.max > 0 && l.used >= l.max * 0.9) a.push({ level: l.used >= l.max ? "bad" : "warn", group: "Licence", text: `${l.label}: ${l.used} of ${l.max} used`, href: "/settings/licence" });
  for (const p of f.notApproved) a.push({ level: "warn", group: "Monthly run", text: `${p.label} not approved yet`, href: p.href });
  const kyc: [keyof AlertFacts["missing"], string][] = [["uan", "UAN"], ["esi", "ESI number"], ["bank", "bank account or IFSC"], ["aadhaar", "Aadhaar"]];
  for (const [k, label] of kyc) if (f.missing[k]) a.push({ level: k === "bank" ? "bad" : "warn", group: "Data", text: `Active workers without ${label}`, href: "/data-health", count: f.missing[k] });
  if (f.unverifiedRules) a.push({ level: "info", group: "Statutory", text: "Statutory rules not yet verified by your expert", href: "/r/statutory", count: f.unverifiedRules });
  if (f.unverifiedActs) a.push({ level: "info", group: "Statutory", text: "Acts and documents not yet verified by your expert", href: "/statutory", count: f.unverifiedActs });
  if (f.openBugs) a.push({ level: "info", group: "Support", text: "Open bug reports", href: "/bugs", count: f.openBugs });
  const rank = { bad: 0, warn: 1, info: 2 };
  return a.sort((x, y) => rank[x.level] - rank[y.level]);
}
