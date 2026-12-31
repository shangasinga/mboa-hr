import { describe, expect, it } from "vitest";
import { DEPARTMENTS, IDS, SITES, makeEmployees } from "../data/seed";
import { buildOrg, levelOf, makesLoop, passOnReportees } from "./people";

const people = makeEmployees();
const org = buildOrg(people);

describe("reporting lines", () => {
  it("gives first and second line managers", () => {
    expect(org.chain(IDS.employee).map((e) => e.name)).toEqual(["Segun Ojo", "Bola Eze", "Halima Garba"]);
  });
  it("puts everyone under the CEO, with a manager who still works here", () => {
    expect(org.below(IDS.ceo).size).toBe(people.filter((e) => e.status === "Active").length - 1);
    expect(people.every((e) => e.id === IDS.ceo || org.get(e.managerId)?.status === "Active")).toBe(true);
  });
  it("keeps teams a workable size and fills every department", () => {
    const sizes = people.filter((e) => e.id !== IDS.ceo).map((e) => org.reports(e.id).length);
    expect(Math.max(...sizes)).toBeLessThan(70);
    for (const s of SITES) for (const d of DEPARTMENTS.slice(0, 8)) expect(people.some((e) => e.site === s.name && e.department === d)).toBe(true);
  });
  it("sets the level from the place in the tree", () => {
    const level = (id: string) => levelOf(org.get(id)!, org).number;
    expect([IDS.ceo, IDS.hr, IDS.supervisor, IDS.employee, IDS.casual].map(level)).toEqual([1, 2, 3, 4, 4]);
  });
  it("stops someone reporting to their own reportee", () => {
    expect(makesLoop(org, IDS.plant, IDS.employee)).toBe(true);
    expect(makesLoop(org, IDS.employee, IDS.plant)).toBe(false);
  });
  it("passes reportees up when a manager leaves", () => {
    const after = buildOrg(passOnReportees(people, IDS.supervisor));
    expect(after.get(IDS.employee)!.managerId).toBe(IDS.plant);
    expect(after.reports(IDS.supervisor)).toEqual([]);
  });
});
