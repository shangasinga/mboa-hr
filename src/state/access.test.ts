import { describe, expect, it } from "vitest";
import type { Letter } from "../core/letters";
import { makeEmployees, IDS } from "../data/seed";
import { maskedAccount, maskedPensionPin, visibleLetters } from "./access";
import { STARTING_ROLES, USERS, userFor } from "./permissions";
import { buildOrg } from "../core/people";

const employees = makeEmployees(30);
const org = buildOrg(employees);
const as = (employeeId: string) => ({ user: userFor(employeeId, USERS, org)!, roles: STARTING_ROLES });
const employee = employees.find((person) => person.id === IDS.employee)!;
const salaryLetter: Letter = { id: "salary", employeeId: employee.id, kind: "Salary review", date: "2026-12-01", title: "Salary", body: ["Confidential"], signedBy: "HR", hasPay: true };

describe("sensitive field selectors", () => {
  it("masks raw bank and pension identifiers from payroll viewers without export permission", () => {
    expect(maskedAccount(as(IDS.ceo), employee)).not.toBe(employee.account);
    expect(maskedPensionPin(as(IDS.ceo), employee)).toBe("Restricted");
    expect(maskedAccount(as(IDS.hr), employee)).toBe(employee.account);
  });

  it("filters salary letters for restricted roles while preserving employee self-service", () => {
    expect(visibleLetters(as(IDS.supervisor), [salaryLetter])).toHaveLength(0);
    expect(visibleLetters(as(IDS.employee), [salaryLetter], employee.id)).toHaveLength(1);
    expect(visibleLetters(as(IDS.finance), [salaryLetter], employee.id)).toHaveLength(1);
  });
});
