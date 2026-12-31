import { describe, expect, it } from "vitest";
import { makeEmployees } from "../data/seed";
import { STARTING_POLICIES, balance, belowLaw, checkRequest, countDays, monthsOfService, yearEnd, type LeaveId } from "./policy";

const policy = (id: LeaveId) => STARTING_POLICIES.find((p) => p.id === id)!;
const w = { ...makeEmployees(1)[0], type: "Permanent" as const, sex: "Woman" as const, startDate: "2023-03-06", serviceDate: "2023-03-06", birthDate: "1990-01-01" };

describe("leave rules", () => {
  it("skips Sundays and public holidays for working days only", () => {
    expect(countDays("2026-12-21", "2026-12-28", "working")).toBe(5);
    expect(countDays("2026-12-21", "2026-12-28", "calendar")).toBe(8);
  });
  it("uses serviceDate rather than the latest employment startDate", () => {
    const employee = { ...w, startDate: "2026-12-01", serviceDate: "2026-03-06" };
    expect(monthsOfService(employee, "2027-03-05")).toBe(11);
    expect(monthsOfService(employee, "2027-03-06")).toBe(12);
  });
  it("carries over up to the limit and reports the rest", () => {
    const b = balance(policy("annual"), w, 2026, [{ policy: "annual", from: "2026-06-01", days: 12 }]);
    expect(b.left).toBe(8);
    expect(yearEnd(policy("annual"), b)).toEqual({ moves: 5, lost: 3 });
  });
  it("counts waiting requests, so days can't be booked twice", () => {
    expect(balance(policy("annual"), w, 2027, [{ policy: "annual", from: "2027-01-11", days: 6, waiting: true }], 5, "2027-03-31").left).toBe(19);
  });
  it("subtracts approved and waiting uses from the year-end carry calculation", () => {
    const b = balance(policy("annual"), w, 2026, [
      { policy: "annual", from: "2026-06-01", days: 12 },
      { policy: "annual", from: "2026-07-01", days: 3, waiting: true },
    ]);
    expect(b.left).toBe(5);
    expect(yearEnd(policy("annual"), b)).toEqual({ moves: 5, lost: 0 });
  });
  it("makes carry-over available only from 1 January through 31 March", () => {
    expect(balance(policy("annual"), w, 2027, [], 5, "2027-03-31")).toMatchObject({ carriedIn: 5, left: 25 });
    expect(balance(policy("annual"), w, 2027, [], 5, "2027-04-01")).toMatchObject({ carriedIn: 0, left: 20 });
    expect(balance(policy("annual"), w, 2027, [], 5)).toMatchObject({ carriedIn: 0, left: 20 });
  });
  it("rejects requests that depend on expired carry-over", () => {
    const uses = [{ policy: "annual" as const, from: "2027-03-01", days: 20 }];
    expect(checkRequest(policy("annual"), w, "2027-03-31", "2027-03-31", true, uses, 5).stops).toEqual([]);
    const expired = checkRequest(policy("annual"), w, "2027-04-01", "2027-04-01", true, uses, 5);
    expect(expired.stops).toEqual(["Only 0 working days are left. This request needs 1."]);
    expect(expired.warns).toEqual(["5 carried-over days expired after 31 March."]);
  });
  it("gives under-16s twelve annual days without reducing generous company policy", () => {
    const youngCasual = { ...w, type: "Casual" as const, birthDate: "2011-04-01" };
    expect(balance(policy("annual"), youngCasual, 2027, [], 0, "2027-03-31").entitlement).toBe(12);
    expect(balance(policy("annual"), youngCasual, 2027, [], 0, "2027-04-01").entitlement).toBe(6);
    expect(balance(policy("annual"), { ...youngCasual, type: "Permanent" as const }, 2027, [], 0, "2027-03-31").entitlement).toBe(20);
  });
  it("gives no annual leave before twelve months", () => {
    const c = checkRequest(policy("annual"), { ...w, startDate: "2000-01-01", serviceDate: "2026-10-01" }, "2027-01-11", "2027-01-12", true, []);
    expect(c.stops[0]).toContain("12 months");
  });
  it("needs ordinary sick leave to be used before extended sick leave", () => {
    const ask = (used: number) => checkRequest(policy("extended-sick"), w, "2027-02-01", "2027-02-06", true, [{ policy: "sick", from: "2027-01-04", days: used }], 0, policy("sick")).stops;
    expect(ask(3)).toEqual(["Use the remaining sick leave first."]);
    expect(ask(12)).toEqual([]);
  });
  it("counts half a day, for one date only", () => {
    const ask = (to: string) => checkRequest(policy("annual"), w, "2027-01-11", to, true, [{ policy: "annual", from: "2027-02-01", days: 19.5 }], 0, undefined, true).stops;
    expect(ask("2027-01-11")).toEqual([]);
    expect(ask("2027-01-12")[0]).toContain("one date");
  });
  it("won't let a policy go below the law", () => {
    expect(STARTING_POLICIES.every((p) => belowLaw(p) === null)).toBe(true);
    expect(belowLaw({ ...policy("maternity"), pay: 0.4 })).toContain("s.54");
    expect(belowLaw({ ...policy("annual"), days: { Casual: 5, Contract: 12, Permanent: 20 } })).toContain("at least 6");
  });
  it("rejects statutory waiting periods without limiting company-only policies", () => {
    expect(belowLaw({ ...policy("annual"), afterMonths: 13 })).toContain("at most 12 months");
    expect(belowLaw({ ...policy("annual"), afterMonths: 12 })).toBeNull();
    expect(belowLaw({ ...policy("sick"), afterMonths: 1 })).toContain("at most 0 months");
    expect(belowLaw({ ...policy("maternity"), afterMonths: 1 })).toContain("at most 0 months");
    expect(belowLaw({ ...policy("paternity"), afterMonths: 24 })).toBeNull();
  });
  it("keeps maternity leave immediate while representing its six-month pay condition", () => {
    expect(policy("maternity").legalMinimum).toMatchObject({ maxAfterMonths: 0, payAfterMonths: 6 });
    const employee = { ...w, serviceDate: "2026-09-01" };
    const early = checkRequest(policy("maternity"), employee, "2027-02-01", "2027-02-02", true, []);
    expect(early.stops).toEqual([]);
    expect(early.warns).toEqual(["Under 6 months of service, the law doesn't guarantee pay during maternity leave."]);
    expect(checkRequest(policy("maternity"), employee, "2027-03-01", "2027-03-02", true, []).warns).toEqual([]);
  });
});
