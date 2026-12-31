import test from "node:test";
import assert from "node:assert/strict";
import { validateActiveEmployeeCsv, validateUserCsv } from "./user-validation.mjs";

test("parses users, skips blank lines, and normalises emails and employee IDs", () => {
  const result = validateUserCsv("\uFEFFemail,employee_id\r\n Person@Example.COM , km-00006 \r\n\r\nother@example.com,KM-00007\n");
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.rows, [
    { line: 2, email: "person@example.com", employeeId: "KM-00006" },
    { line: 4, email: "other@example.com", employeeId: "KM-00007" },
  ]);
});

test("reports malformed column counts with their source lines", () => {
  const result = validateUserCsv("email,employee_id\nperson@example.com\na@example.com,KM-00001,extra");
  assert.deepEqual(result.errors, [
    { line: 2, message: "expected 2 columns (email,employee_id), found 1" },
    { line: 3, message: "expected 2 columns (email,employee_id), found 3" },
  ]);
});

test("validates every row instead of stopping at the first bad value", () => {
  const result = validateUserCsv("not-an-email,KM-1\nalso-bad,nope");
  assert.equal(result.errors.length, 4);
  assert.match(result.errors[0].message, /invalid email/);
  assert.match(result.errors[1].message, /invalid employee ID/);
  assert.equal(result.errors[2].line, 2);
  assert.equal(result.errors[3].line, 2);
});

test("rejects duplicate emails and employee IDs case-insensitively", () => {
  const result = validateUserCsv("email,employee_id\nPerson@example.com,km-00001\nperson@example.COM,KM-00002\nother@example.com,KM-00001");
  assert.deepEqual(result.errors, [
    { line: 3, message: "duplicate email (first used on line 2): person@example.com" },
    { line: 4, message: "duplicate employee ID (first used on line 2): KM-00001" },
  ]);
});

test("checks employee IDs against an optional active registry case-insensitively", () => {
  const result = validateUserCsv(
    "email,employee_id\na@example.com,KM-00001\nb@example.com,KM-00002",
    new Set(["km-00001"]),
  );
  assert.deepEqual(result.errors, [
    { line: 3, message: "employee is not in the active registry: KM-00002" },
  ]);
});

test("rejects an empty user list", () => {
  const result = validateUserCsv("email,employee_id\n\n");
  assert.deepEqual(result.errors, [{ line: 1, message: "no user rows found" }]);
});

test("parses and normalises an active employee registry", () => {
  const result = validateActiveEmployeeCsv("\uFEFFemployee_id\nkm-00001\nKM-00002\n");
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.employeeIds, ["KM-00001", "KM-00002"]);
});

test("reports malformed, invalid, and duplicate active registry rows", () => {
  const result = validateActiveEmployeeCsv("employee_id\nKM-00001\nKM-00002,extra\nbad\nkm-00001");
  assert.deepEqual(result.errors, [
    { line: 3, message: "expected 1 column (employee_id), found 2" },
    { line: 4, message: "invalid employee ID: bad" },
    { line: 5, message: "duplicate employee ID (first used on line 2): KM-00001" },
  ]);
});

test("rejects an empty active employee registry", () => {
  const result = validateActiveEmployeeCsv("employee_id\n");
  assert.deepEqual(result.errors, [{ line: 1, message: "no active employee IDs found" }]);
});
