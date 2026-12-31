import { describe, expect, it } from "vitest";
import { makeEmployees } from "../data/seed";
import { PERIOD } from "../data/dates";
import { ngn } from "./money";
import { checkMonthlyInputs, emptyInput, parseCsv, toCsv } from "./inputs";

const employees = makeEmployees(40);
const byId = new Map(employees.map((employee) => [employee.id, employee]));
const valid = () => ({ ...emptyInput(employees[10].id, PERIOD.key), note: "Reviewed monthly exception", bonus: ngn(5_000) });

describe("monthly payroll inputs", () => {
  it("accepts exceptions without requiring daily rows for the rest of the workforce", () => {
    const result = checkMonthlyInputs([valid()], byId, PERIOD);
    expect(result.good).toHaveLength(1);
    expect(result.issues).toHaveLength(0);
  });

  it("rejects duplicates within a file and against approved inputs", () => {
    const first = valid();
    const result = checkMonthlyInputs([first, { ...first, line: 3 }], byId, PERIOD);
    expect(result.issues.map((issue) => issue.kind)).toContain("Duplicate employee");
    const existing = checkMonthlyInputs([{ ...first, line: 4 }], byId, PERIOD, [first]);
    expect(existing.issues.map((issue) => issue.kind)).toContain("Duplicate employee");
  });

  it("rejects non-finite amounts, excessive days and missing reasons", () => {
    const invalidAmount = { ...valid(), line: 3, employeeId: employees[11].id, bonus: Number.POSITIVE_INFINITY };
    const invalidDays = { ...valid(), line: 4, employeeId: employees[12].id, bonus: 0, unpaidDays: 1000 };
    const noReason = { ...valid(), line: 5, employeeId: employees[13].id, note: "" };
    const result = checkMonthlyInputs([invalidAmount, invalidDays, noReason], byId, PERIOD);
    expect(result.issues.map((issue) => issue.kind)).toEqual(["Invalid amount", "Invalid days", "Reason missing"]);
  });

  it("rejects work outside the employee's service and the current period", () => {
    const employee = employees[10];
    const before = { ...valid(), employeeId: employee.id };
    employee.startDate = "2027-02-01";
    expect(checkMonthlyInputs([before], byId, PERIOD).issues[0].kind).toBe("Not employed in this period");
    expect(checkMonthlyInputs([{ ...valid(), period: "2026-11" }], byId, PERIOD).issues[0].kind).toBe("Outside pay period");
  });

  it("keeps CSV parsing and formula-injection protection", () => {
    expect(parseCsv('a,b\r\n"1, one","two"\r\n')).toEqual([["a", "b"], ["1, one", "two"]]);
    expect(toCsv([["=formula", "safe"]])).toBe("'=formula,safe");
  });
});
