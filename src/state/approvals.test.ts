import { describe, expect, it } from "vitest";
import { PERIOD } from "../data/dates";
import { IDS, makeEmployees } from "../data/seed";
import { STARTING_POLICIES } from "../leave/policy";
import { ngn } from "../payroll/money";
import { approve, awayToday, canUpdateLine, stepsFor, unpaidLeaveDays, whyNot, type Approval, type ApprovalBody, type Company } from "./approvals";
import { runPayroll } from "./payrun";
import { STARTING_ROLES, USERS, type User } from "./permissions";

const [hr, hrbp, segun, bola, peace, , finance, ceo] = USERS;
const people = makeEmployees();
const get = (id?: string) => people.find((e) => e.id === id);
const company = (...away: string[]): Company => ({ get, isAway: (id) => away.includes(id) });
const as = (user: User) => ({ user, roles: STARTING_ROLES });
const e = get(IDS.employee)!;
const newBoss = people.find((p) => p.role === "Quality supervisor" && p.site === e.site)!;
const okon: User = { ...segun, name: newBoss.name, employeeId: newBoss.id };
const leave: Approval = { id: "2", createdBy: e.name, status: "Waiting", steps: [{ role: "Line manager" }], body: { kind: "leave", request: { employeeId: e.id, policy: "extended-sick", from: "2026-12-07", to: "2026-12-19", days: 12, hasDocument: true } } };
const transfer: ApprovalBody = { kind: "transfer", employeeId: e.id, move: { department: "Quality", site: e.site, role: "Checker", managerId: newBoss.id }, effective: "2027-01-01", reason: "" };
const ask = (by: User): Approval => ({ id: "3", createdBy: by.name, status: "Waiting", body: transfer, steps: stepsFor(transfer, by, company()) });

describe("leave follows the org tree", () => {
  it("belongs to the first line manager, never to HR", () => {
    expect(whyNot(leave, as(segun), company())).toBeNull();
    for (const u of [bola, hr, hrbp, ceo]) expect(whyNot(leave, as(u), company())).toBe("Waiting for Segun Ojo");
    expect(whyNot(leave, as(peace), company())).toContain("own request");
  });
  it("moves up only while the manager is away, then keeps going up", () => {
    expect(whyNot(leave, as(bola), company(IDS.supervisor))).toBeNull();
    expect(whyNot(leave, as(segun), company(IDS.supervisor))).toBe("Waiting for Bola Eze, because Segun Ojo is away");
    expect(whyNot(leave, as(ceo), company(IDS.supervisor, IDS.plant))).toBeNull();
    expect(whyNot(leave, as(hr), company(IDS.supervisor, IDS.plant))).toContain("Halima Garba");
  });
  it("counts approved leave and marked absence as away, but not half a day", () => {
    const of = (id: string, half?: "Morning"): Approval => ({ ...leave, status: "Approved", body: { kind: "leave", request: { employeeId: id, policy: "annual", from: "2026-12-31", to: "2026-12-31", days: 1, hasDocument: true, half } } });
    expect([...awayToday([of("a"), of("b", "Morning"), { ...of("c"), status: "Waiting" }], ["d"], "2026-12-31")]).toEqual(["a", "d"]);
  });
});

describe("transfers", () => {
  it("need both managers, then the HR business partner updates the line", () => {
    let a = ask(hrbp);
    expect(whyNot(a, as(okon), company())).toBe("Waiting for Segun Ojo");
    a = approve(a, segun, company());
    expect([a.status, whyNot(a, as(okon), company())]).toEqual(["Waiting", null]);
    a = approve(a, okon, company());
    expect(a.status).toBe("To update");
    expect([hrbp, hr, segun].map((u) => canUpdateLine(a, as(u), company()))).toEqual([true, false, false]);
    expect(canUpdateLine(a, as(hr), company(IDS.hrbp))).toBe(true);
  });
  it("counts a manager's own proposal as their approval", () => {
    expect(ask(segun).steps.map((s) => s.by)).toEqual(["Segun Ojo", undefined]);
  });
  it("doesn't get stuck when one person covers both managers", () => {
    expect(approve(ask(hrbp), bola, company(IDS.supervisor, newBoss.id, newBoss.managerId!)).status).toBe("To update");
  });
});

describe("pay", () => {
  const pay: Approval = { id: "1", createdBy: hrbp.name, status: "Waiting", steps: [{ role: "Finance head" }, { role: "CEO" }], body: { kind: "pay", employeeId: e.id, from: e.salary, to: { ...e.salary, basic: e.salary.basic + ngn(1_000) }, effective: "2027-01-01", reason: "" } };
  it("goes to finance, then the CEO, and never to the line manager", () => {
    expect(whyNot(pay, as(finance), company())).toBeNull();
    expect(whyNot(pay, as(segun), company())).toBe("Waiting for the finance head");
    expect(whyNot(approve(pay, finance, company()), as(ceo), company())).toBeNull();
    expect(whyNot({ ...pay, createdBy: finance.name }, as(finance), company())).toContain("proposed");
  });
  it("passes half-pay leave and half days to payroll", () => {
    const off = unpaidLeaveDays([{ ...leave, status: "Approved" }], STARTING_POLICIES, PERIOD);
    expect(off[e.id]).toBe(6);
    expect(runPayroll([e], [], PERIOD, { [e.id]: { unpaid: off[e.id], halfPay: 0 } })[0].daysPayable).toBe(21);
  });
});
