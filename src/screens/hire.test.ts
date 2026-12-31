import { expect, it } from "vitest";
import { makeEmployees } from "../data/seed";
import { createDefaultEmployeeUser } from "../state/accounts";
import { hireColumns, hireError, hireRows } from "./hire";

const header = hireColumns.join(",");
const row = "Ada,Woman,08012345678,ada@example.org,,Casual,Packer,Agbara plant,Team A,2026-12-29,15000,0,0,0,Ghanaian,yes";

it("rejects incomplete headers before reading contacts and flags uneven rows", () => {
  expect(hireRows("name\nAda").error).toContain("phone");
  expect(hireRows(`${header},phone\n${row},`).error).toContain("unique");
  expect(hireRows(`${header}\nAda`).rows[0].error).toContain("columns");
});

it("accepts legacy templates and keeps pension eligibility independent of nationality", () => {
  const legacy = [header, row].map((s) => s.split(",").slice(0, -2).join(",")).join("\n");
  expect(hireRows(legacy).rows[0]).toMatchObject({ error: "", nationality: "Nigerian", pensionEligible: true });
  expect(hireRows(`${header}\n${row}`).rows[0]).toMatchObject({ error: "", nationality: "Ghanaian", pensionEligible: true });
  expect(hireRows(`${header}\n${row.replace("Ghanaian,yes", "Nigerian,no")}`).rows[0].pensionEligible).toBe(false);
  expect(hireRows(`${header}\n${row.replace("yes", "maybe")}`).rows[0].error).toContain("pension");
});

it("blocks both rows for normalized phone and cross-column email collisions", () => {
  for (const other of [row.replace("08012345678", "00234 8012345678").replace("ada@", "bob@"),
    row.replace("08012345678,ada@example.org,", ",,ADA@example.org")]) {
    const { rows } = hireRows(`${header}\n${row}\n${other}`);
    expect(rows.map((r) => r.error)).toEqual([expect.stringContaining("duplicated"), expect.stringContaining("duplicated")]);
  }
});

it("checks existing work contacts and account-only emails before saving", () => {
  const existing = { ...makeEmployees(1)[0], phone: "", profile: { contacts: { work: { email: "ada@example.org", phone: "08012345678" } } } };
  const hire = { ...existing, id: "new", profile: { contacts: { personal: { email: "ADA@example.org" } } } };
  expect(hireError(hire, [], [createDefaultEmployeeUser(existing)])?.employeeId).toBe(existing.id);
  expect(hireError({ ...hire, profile: undefined, phone: "+2348012345678" }, [existing], [])?.employeeId).toBe(existing.id);
  expect(hireError({ ...hire, phone: "bad" }, [], [])?.message).toContain("phone");
  expect(hireError({ ...hire, profile: undefined }, [existing], [])).toBeUndefined();
});
