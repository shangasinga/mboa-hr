import type { Employee, Extra } from "../data/types";
import { scheduledDays } from "./calendar";
import type { Money } from "./money";

export const MAX_CSV_BYTES = 2_000_000;
export const MAX_INPUT_ROWS = 6_000;

export interface PayrollInputRow {
  id: string;
  line: number;
  employeeId: string;
  period: string;
  unpaidDays: number;
  halfPayDays: number;
  overtimeOnPayroll: Money;
  overtimeInCash: Money;
  bonus: Money;
  advanceRepayment: Money;
  noticePay: Money;
  accruedLeavePay: Money;
  terminationCompensation: Money;
  note: string;
  source: string;
}

export type InputIssueKind = "Unknown employee" | "Duplicate employee" | "Outside pay period" | "Not employed in this period" | "Invalid days" | "Invalid amount" | "Reason missing";
export interface InputIssue { row: PayrollInputRow; kind: InputIssueKind; help: string }

export const emptyInput = (employeeId: string, period: string, line = 2, source = "Manual"): PayrollInputRow => ({
  id: `${source}-${line}-${employeeId}`,
  line,
  employeeId,
  period,
  unpaidDays: 0,
  halfPayDays: 0,
  overtimeOnPayroll: 0,
  overtimeInCash: 0,
  bonus: 0,
  advanceRepayment: 0,
  noticePay: 0,
  accruedLeavePay: 0,
  terminationCompensation: 0,
  note: "",
  source,
});

const amountKeys = ["overtimeOnPayroll", "overtimeInCash", "bonus", "advanceRepayment", "noticePay", "accruedLeavePay", "terminationCompensation"] as const;
const hasValues = (row: PayrollInputRow) => row.unpaidDays !== 0 || row.halfPayDays !== 0 || amountKeys.some((key) => row[key] !== 0);

export function checkMonthlyInputs(
  rows: PayrollInputRow[],
  employees: Map<string, Employee>,
  period: { key: string; start: string; end: string },
  existing: PayrollInputRow[] = [],
): { good: PayrollInputRow[]; issues: InputIssue[] } {
  const seen = new Set(existing.filter((row) => row.period === period.key).map((row) => row.employeeId));
  const good: PayrollInputRow[] = [];
  const issues: InputIssue[] = [];
  for (const row of rows) {
    const employee = employees.get(row.employeeId);
    let kind: InputIssueKind | null = null;
    let help = "";
    if (!employee) { kind = "Unknown employee"; help = "Use an employee ID from the current fake factory."; }
    else if (row.period !== period.key) { kind = "Outside pay period"; help = `Use ${period.key}.`; }
    else if (seen.has(row.employeeId)) { kind = "Duplicate employee"; help = "Combine all exceptions for this employee into one row."; }
    else if (employee.startDate > period.end || (employee.exitDate && employee.exitDate < period.start)) { kind = "Not employed in this period"; help = "The employee has no payable service in this month."; }
    else if (!Number.isFinite(row.unpaidDays) || !Number.isFinite(row.halfPayDays) || row.unpaidDays < 0 || row.halfPayDays < 0 || row.unpaidDays + row.halfPayDays / 2 > scheduledDays(employee, period)) {
      kind = "Invalid days"; help = "Unpaid and half-pay days must be positive and cannot exceed scheduled days.";
    } else if (amountKeys.some((key) => !Number.isSafeInteger(row[key]) || row[key] < 0)) {
      kind = "Invalid amount"; help = "Amounts must be finite, non-negative numbers within the supported range.";
    } else if (hasValues(row) && !row.note.trim()) {
      kind = "Reason missing"; help = "Explain the adjustment for the approval and audit trail.";
    }
    if (kind) issues.push({ row, kind, help });
    else {
      seen.add(row.employeeId);
      good.push(row);
    }
  }
  return { good, issues };
}

export function rowFromExtra(extra: Extra, line: number): PayrollInputRow {
  const row = emptyInput(extra.employeeId, extra.period, line, "Manual");
  row.id = extra.id;
  row.note = extra.note;
  if (extra.kind === "Overtime, with salary") row.overtimeOnPayroll = extra.amount;
  else if (extra.kind === "Overtime, petty cash") row.overtimeInCash = extra.amount;
  else if (extra.kind === "Bonus") row.bonus = extra.amount;
  else if (extra.kind === "Advance repayment") row.advanceRepayment = extra.amount;
  else if (extra.kind === "Notice pay") row.noticePay = extra.amount;
  else if (extra.kind === "Accrued leave pay") row.accruedLeavePay = extra.amount;
  else row.terminationCompensation = extra.amount;
  return row;
}

/** Splits a CSV into rows while supporting quoted cells and spreadsheet-safe exports. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", quoted = false;
  const src = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") { row.push(cell.trim()); cell = ""; }
    else if (c === "\n") { row.push(cell.trim()); rows.push(row); row = []; cell = ""; }
    else if (c !== "\r") cell += c;
  }
  if (cell || row.length) { row.push(cell.trim()); rows.push(row); }
  return rows.filter((r) => r.some(Boolean));
}

export function toCsv(rows: (string | number)[][]): string {
  return rows.map((r) => r.map((v) => {
    let s = String(v);
    if (typeof v === "string" && /^[=+\-@]/.test(s)) s = `'${s}`;
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }).join(",")).join("\n");
}
