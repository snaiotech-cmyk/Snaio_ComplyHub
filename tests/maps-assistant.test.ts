/** Change #3: the 6-month and yearly maps' months, and the rule-based assistant's answers for each role. */
import { describe, expect, it } from "vitest";
import { answer, quickChips, type AssistantContext } from "@/lib/assistant";
import { monthsFor } from "@/lib/services/maps";

const owner: AssistantContext = { role: "owner", name: "Asha Rao", canChatTeam: true, approvals: 3,
  progress: { label: "Nov 2026", done: 5, total: 12, pct: 42, overdue: 2, next: { label: "Upload PF ECR and pay PF", href: "/reports" } } };

describe("maps", () => {
  it("covers the calendar half and the financial year", () => {
    expect(monthsFor("half", 2026, 11).map((m) => m.month)).toEqual([7, 8, 9, 10, 11, 12]);
    expect(monthsFor("half", 2026, 2).map((m) => m.month)).toEqual([1, 2, 3, 4, 5, 6]);
    const fy = monthsFor("year", 2027, 1);
    expect(fy[0]).toEqual({ year: 2026, month: 4 });
    expect(fy[11]).toEqual({ year: 2027, month: 3 });
  });
});

describe("assistant", () => {
  it("says where the person stopped and links to the step", () => {
    const r = answer("Where did I stop?", owner);
    expect(r.text).toContain("5 of 12 steps done (42%)");
    expect(r.text).toContain("You stopped at: Upload PF ECR and pay PF");
    expect(r.text).toContain("2 items are late");
    expect(r.links?.[0]).toEqual({ label: "Do it now", href: "/reports" });
  });

  it("counts approvals and answers how-tos from the FAQ", () => {
    expect(answer("what is waiting for my approval", owner).text).toBe("3 items wait for your approval.");
    expect(answer("how do I run payroll", owner).links?.[0].href).toBe("/run-month");
    expect(answer("transfer a worker to another site", owner).links?.[0].href).toBe("/transfers");
  });

  it("offers a bug report and the team chat by role", () => {
    expect(answer("raise a bug", owner).bugForm).toBe(true);
    expect(answer("talk to the team", owner).links?.[0].href).toBe("/chat");
    expect(answer("talk to the team", { ...owner, role: "sitehr", canChatTeam: false }).links).toBeUndefined();
    expect(answer("raise a bug", { role: "employee", name: "Ravi", canChatTeam: false }).bugForm).toBeUndefined();
  });

  it("keeps employees to their own questions", () => {
    const emp: AssistantContext = { role: "employee", name: "Ravi", canChatTeam: false, employee: { checkedIn: false, checkinOn: true, lastPayslip: "11/2026" } };
    expect(answer("what should I do today", emp).text).toContain("not checked in today");
    expect(answer("where are my payslips", emp).links?.[0].href).toBe("/me/payslips");
    expect(answer("how do I run payroll", emp).text).toMatch(/not sure/);
    expect(quickChips("employee")).not.toContain("Raise a bug");
  });
});

describe("assistant and approvals follow the plan", () => {
  it("is not on Basic; approvals start at Professional", async () => {
    const { SYSTEM_PLANS, featureForPath } = await import("@/lib/plans");
    const plan = (c: string) => SYSTEM_PLANS.find((p) => p.code === c)!.features;
    expect(plan("basic")).not.toContain("assistant");
    for (const c of ["standard", "professional", "enterprise"]) expect(plan(c), c).toContain("assistant");
    expect(featureForPath("/approvals")).toBe("approvals");
    expect(plan("basic")).not.toContain("payroll");
    expect(plan("standard")).not.toContain("approvals");
    expect(plan("professional")).toContain("approvals");
    expect(featureForPath("/statutory")).toBeNull(); // statutory on every plan
  });

  it("answers only about screens in the plan", () => {
    const standard = ["quick", "pdf", "excel", "registers", "returns", "clm", "masters", "payroll", "statutory-files", "joining", "exits", "audit-log", "assistant"];
    const noPayroll: AssistantContext = { role: "owner", name: "Asha", canChatTeam: true, features: ["quick", "pdf", "assistant"] };
    expect(answer("how do I run payroll", noPayroll).text).toMatch(/not part of your plan/);
    expect(answer("how do I run payroll", { ...noPayroll, features: standard }).links?.[0].href).toBe("/run-month");
    expect(answer("build my own custom report", { ...noPayroll, features: standard }).text).toMatch(/not part of your plan/);
    expect(answer("how do acts work in my state", noPayroll).links?.[0].href).toBe("/statutory");
    expect(quickChips("owner", noPayroll.features)).not.toContain("How do I run payroll?");
    expect(quickChips("owner", noPayroll.features)).not.toContain("What is waiting for my approval?");
    expect(quickChips("owner", standard)).toContain("How do I run payroll?");
    expect(answer("what is waiting for my approval", { ...noPayroll, approvals: 2 }).text).not.toMatch(/2 items/);
  });
});
