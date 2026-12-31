import { describe, expect, it } from "vitest";
import { IDS, makeEmployees } from "../data/seed";
import { buildOrg } from "./people";
import { CARD, depthBelow, layoutTree, openToLevel } from "./tree";

const people = makeEmployees();
const org = buildOrg(people);
const ceo = org.get(IDS.ceo)!;

describe("org chart layout", () => {
  it("shows every active employee once, from the CEO to the last person", () => {
    const all = layoutTree(ceo, openToLevel(ceo, 99, org), org);
    expect(new Set(all.people.map((p) => p.employee.id)).size).toBe(people.filter((e) => e.status === "Active").length);
    expect(all.people.length).toBe(people.filter((e) => e.status === "Active").length);
    expect(depthBelow(ceo, org)).toBe(5);
  });
  it("never draws one card over another", () => {
    const { people: cards, width, height } = layoutTree(ceo, openToLevel(ceo, 99, org), org);
    const rows = new Map<number, number[]>();
    for (const c of cards) rows.set(c.y, [...(rows.get(c.y) ?? []), c.x]);
    for (const xs of rows.values()) { xs.sort((a, b) => a - b); for (let i = 1; i < xs.length; i++) expect(xs[i] - xs[i - 1]).toBeGreaterThanOrEqual(CARD.width); }
    expect(cards.every((c) => c.x >= 0 && c.x + CARD.width <= width + 1 && c.y + CARD.height <= height)).toBe(true);
  });
  it("shows only the root when nothing is open", () => {
    expect(layoutTree(ceo, new Set(), org).people.length).toBe(1);
  });
});
