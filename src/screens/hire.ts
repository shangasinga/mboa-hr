import { isDate } from "../data/dates";
import { TEAMS } from "../data/seed";
import type { Employee } from "../data/types";
import { parseCsv } from "../payroll/inputs";
import { findAccountDuplicate, isValidEmail, isValidPhone, normaliseEmail, normalisePhone } from "../state/accounts";
import type { User } from "../state/permissions";

export function hireError(employee: Employee, employees: Employee[], users: User[]) {
  const contacts = employee.profile?.contacts;
  if (!employee.name.trim() || !employee.nationality.trim()) return { message: "Enter a name and nationality" };
  if (!isDate(employee.startDate)) return { message: "Enter a valid hiring date (YYYY-MM-DD)" };
  if ([contacts?.personal?.email, contacts?.work?.email].some((v) => v && !isValidEmail(v))) return { message: "Invalid email address" };
  if ([employee.phone, contacts?.work?.phone].some((v) => v && !isValidPhone(v))) return { message: "Invalid phone number" };
  const duplicate = findAccountDuplicate(employee, employees, users);
  if (duplicate) {
    const field = { employeeId: "Employee ID", phone: "Phone", email: "Email" }[duplicate.kind];
    return { message: `${field} already belongs to ${duplicate.employeeId}`, employeeId: duplicate.employeeId };
  }
}

const required = ["name", "sex", "phone", "personal_email", "work_email", "type", "role", "site", "team", "start_date", "basic", "housing", "transport", "other"];
export const hireColumns = [...required, "nationality", "pension_eligible"];

export function hireRows(text: string) {
  const [head = [], ...body] = parseCsv(text);
  const missing = required.filter((column) => !head.includes(column));
  if (missing.length) return { error: `These columns are missing: ${missing.join(", ")}.`, rows: [] };
  if (head.includes("") || new Set(head).size !== head.length) return { error: "Column names must be unique and non-empty.", rows: [] };
  if (!body.length) return { error: "Add at least one employee row.", rows: [] };

  // Count both email columns together so neither conflicting row is imported.
  const counts = new Map<string, number>();
  const records = body.map((cells) => {
    const f = Object.fromEntries(head.map((h, i) => [h, cells[i] ?? ""]));
    const keys = new Set([normalisePhone(f.phone), normaliseEmail(f.personal_email), normaliseEmail(f.work_email)].filter(Boolean));
    const aligned = cells.length === head.length;
    if (aligned) for (const key of keys) counts.set(key, (counts.get(key) ?? 0) + 1);
    return { f, keys, aligned };
  });
  const rows = records.map(({ f, keys, aligned }) => {
    const pension = f.pension_eligible?.toLowerCase() ?? "yes";
    let error = "";
    if (!aligned) error = `Expected ${head.length} columns`;
    else if (![...keys].every((key) => counts.get(key) === 1)) error = "Phone or email is duplicated in this file";
    else if (!["Casual", "Contract", "Permanent"].includes(f.type)) error = "type must be Casual, Contract or Permanent";
    else if (!["Woman", "Man"].includes(f.sex)) error = "sex must be Woman or Man";
    else if (f.team && !TEAMS.includes(f.team)) error = `Unknown team "${f.team}"`;
    else if (!["yes", "no"].includes(pension)) error = "pension_eligible must be yes or no";
    return { f, error, nationality: f.nationality ?? "Nigerian", pensionEligible: pension === "yes" };
  });
  return { error: "", rows };
}
