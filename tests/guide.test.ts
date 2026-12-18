import { describe, expect, it } from "vitest";
import { canMark, dueDate, monthGuide, setupProgress, setupSteps, summary, type MonthFacts, type SetupFacts } from "@/lib/guide";

const base = (o: Partial<MonthFacts> = {}): MonthFacts => ({
  year: 2026, month: 11, today: "2026-12-01", activeSites: 2,
  periods: [{ status: "Open", hasAttendance: false }, { status: "Open", hasAttendance: false }],
  tasks: {}, totals: { tds: 0, pt: 0, lwf: 0, pf: 0, esi: 0 }, ...o,
});
const state = (f: MonthFacts) => Object.fromEntries(monthGuide(f).map((s) => [s.key, s.state]));

describe("guide map", () => {
  it("due dates fall in the month after the wage month", () => {
    expect(dueDate(2026, 11, 15)).toBe("2026-12-15");
    expect(dueDate(2026, 12, 7)).toBe("2027-01-07");
    expect(dueDate(2027, 1, 0)).toBe("2027-02-28");
    expect(dueDate(2027, 1, 31)).toBe("2027-02-28");
  });

  it("not opened at all: opening is the next task", () => {
    const s = state(base({ periods: [] }));
    expect(s.open).toBe("next");
    expect(s.attendance).toBe("waiting");
    expect(s["owner-signoff"]).toBe("waiting");
  });

  it("opened for some sites only: open is not done", () => {
    expect(state(base({ periods: [{ status: "Open", hasAttendance: false }], activeSites: 2 })).open).toBe("next");
    expect(state(base({ today: "2026-12-02", periods: [] })).open).toBe("overdue");
  });

  it("attendance uploaded: payroll is next; late steps turn overdue", () => {
    const s = state(base({ today: "2026-12-04", periods: [{ status: "Open", hasAttendance: true }, { status: "Attendance Validated", hasAttendance: true }] }));
    expect(s.open).toBe("done");
    expect(s.attendance).toBe("done");
    expect(s.payroll).toBe("next");
    const late = state(base({ today: "2026-12-09", periods: [{ status: "Open", hasAttendance: true }, { status: "Open", hasAttendance: true }] }));
    expect(late.payroll).toBe("overdue");
  });

  it("after approval: downloads tick steps; steps with no amount are not needed", () => {
    const f = base({
      today: "2026-12-08", periods: [{ status: "Approved", hasAttendance: true }, { status: "Approved", hasAttendance: true }],
      tasks: { "bank-file": { at: "2026-12-06T10:00:00Z" } }, totals: { tds: 0, pt: 400, lwf: 0, pf: 5000, esi: 900 },
    });
    const s = state(f);
    expect(s["bank-file"]).toBe("done");
    expect(s["tds-paid"]).toBe("na");
    expect(s["lwf-paid"]).toBe("na");
    expect(s["pt-paid"]).not.toBe("na");
    expect(s.registers).toBe("next");
    expect(s["owner-signoff"]).toBe("waiting");
    expect(summary(monthGuide(f)).next?.key).toBe("registers");
  });

  it("a step done out of order marks the skipped step", () => {
    const f = base({
      today: "2026-12-21", periods: [{ status: "Locked", hasAttendance: true }, { status: "Locked", hasAttendance: true }],
      tasks: { registers: { at: "x" }, "owner-signoff": { at: "y", by: "Owner" } }, totals: { tds: 0, pt: 0, lwf: 0, pf: 1, esi: 1 },
    });
    const views = monthGuide(f);
    const bank = views.find((v) => v.key === "bank-file")!;
    expect(bank.missed).toBe(true);
    expect(bank.state).toBe("overdue");
    expect(summary(views).missed.map((m) => m.key)).toContain("bank-file");
    // the late bank step is what to do now; the auditor step can be done too
    expect(summary(views).next?.key).toBe("bank-file");
    expect(views.find((v) => v.key === "auditor")!.state).toBe("due");
  });

  it("all done", () => {
    const tasks = Object.fromEntries(["bank-file", "registers", "pf-ecr", "esi-file", "owner-signoff", "auditor"].map((k) => [k, { at: "z" }]));
    const f = base({ periods: [{ status: "Locked", hasAttendance: true }, { status: "Locked", hasAttendance: true }], filings: ["pf-challan", "pf-ecr", "pf-payment", "esi-challan", "esi-contribution"], tasks, totals: { tds: 0, pt: 0, lwf: 0, pf: 1, esi: 1 } });
    const s = summary(monthGuide(f));
    expect(s.next).toBeNull();
    expect(s.done).toBe(s.total);
  });

  it("only the owner signs off; automatic steps cannot be ticked", () => {
    const steps = monthGuide(base());
    const signoff = steps.find((s) => s.key === "owner-signoff")!;
    expect(canMark(signoff, "owner")).toBe(true);
    expect(canMark(signoff, "division")).toBe(false);
    expect(canMark(steps.find((s) => s.key === "approve")!, "owner")).toBe(false);
    expect(canMark(steps.find((s) => s.key === "auditor")!, "division")).toBe(true);
    expect(canMark(steps.find((s) => s.key === "auditor")!, "sitehr")).toBe(false);
  });
});

describe("setup wizard", () => {
  const empty: SetupFacts = {
    company: { name: true, address: false, pf: false, esi: false, signatory: false, logo: false, pan: false, gstin: false },
    clients: 0, sites: 0, siteStatesWithoutRules: [], siteStatesWithoutMinWage: [], employees: 0, placements: 0, bankLayouts: 1, periods: 0, skipped: [],
  };
  it("starts with company details and walks the steps in order", () => {
    const p = setupProgress(setupSteps(empty));
    expect(p.next?.key).toBe("company");
    expect(p.requiredLeft).toBe(7);
  });
  it("flags states without rules or minimum wages", () => {
    const steps = setupSteps({ ...empty, company: { ...empty.company, address: true, pf: true, signatory: true }, clients: 1, sites: 2, siteStatesWithoutMinWage: ["Kerala"] });
    const p = setupProgress(steps);
    expect(p.next?.key).toBe("letterhead");
    const rules = steps.find((s) => s.key === "rules")!;
    expect(rules.done).toBe(false);
    expect(rules.detail).toContain("Kerala");
  });
  it("optional steps can be skipped", () => {
    const steps = setupSteps({ ...empty, company: { ...empty.company, address: true, pf: true, signatory: true }, skipped: ["letterhead"] });
    expect(setupProgress(steps).next?.key).toBe("clients");
  });
});
