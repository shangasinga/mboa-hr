import { PERIOD, TODAY, daysBetween, workingDays } from "../data/dates";
import type { Employee } from "../data/types";
import { totalSalary } from "../data/types";
import { calculatePay, emptyYtd, type PayResult, type YearToDate } from "../payroll/calculate";
import { payableDays } from "../payroll/calendar";
import type { PayrollInputRow } from "../payroll/inputs";
import { csvMoney, sumMoney, type Money } from "../payroll/money";
import { rulesFor, type RuleSet } from "../payroll/rules";

export interface PayLine extends PayResult {
  employee: Employee;
  period: string;
  workingDays: number;
  scheduledDays: number;
  daysPayable: number;
  unpaidDays: number;
  halfPayDays: number;
}

export type RunStatus = "Draft" | "Calculated" | "Waiting for Finance" | "Waiting for CEO" | "Approved" | "Locked" | "Superseded";
export type PaymentStatus = "Exported" | "Cancelled" | "Sent" | "Paid" | "Failed";
export interface PaymentBatch {
  id: string;
  status: PaymentStatus;
  filename: string;
  rows: number;
  total: Money;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
}

export interface PayRun {
  id: string;
  companyId: string;
  period: typeof PERIOD;
  version: number;
  supersedesId?: string;
  status: RunStatus;
  lines: PayLine[];
  inputs: PayrollInputRow[];
  rules: RuleSet;
  preparedBy?: string;
  financeApprovedBy?: string;
  ceoApprovedBy?: string;
  reasons: Record<string, string>;
  sentBack?: string;
  createdAt: string;
  paymentBatches: PaymentBatch[];
  remittances: Record<string, "Calculated" | "Remitted">;
}

export function runPayroll(
  employees: Employee[],
  inputs: PayrollInputRow[],
  period: typeof PERIOD,
  leave: Record<string, { unpaid: number; halfPay: number }> = {},
  ytd: Record<string, YearToDate> = {},
): PayLine[] {
  const rules = rulesFor(period.end);
  const days = workingDays(period.start, period.end).length;
  const byEmployee = new Map<string, PayrollInputRow[]>();
  for (const row of inputs.filter((item) => item.period === period.key)) byEmployee.set(row.employeeId, [...(byEmployee.get(row.employeeId) ?? []), row]);
  const sum = (rows: PayrollInputRow[], key: "overtimeOnPayroll" | "overtimeInCash" | "bonus" | "advanceRepayment" | "noticePay" | "accruedLeavePay" | "terminationCompensation") => rows.reduce((total, row) => total + row[key], 0);
  const lines: PayLine[] = [];
  for (const employee of employees) {
    const scheduled = payableDays(employee, period, 0, 0);
    if (!scheduled) continue;
    const rows = byEmployee.get(employee.id) ?? [];
    const unpaidDays = rows.reduce((total, row) => total + row.unpaidDays, 0) + (leave[employee.id]?.unpaid ?? 0);
    const halfPayDays = rows.reduce((total, row) => total + row.halfPayDays, 0) + (leave[employee.id]?.halfPay ?? 0);
    const daysPayable = payableDays(employee, period, unpaidDays, halfPayDays);
    const result = calculatePay({
      salary: employee.salary,
      workingDays: days,
      daysPayable,
      overtimeOnPayroll: sum(rows, "overtimeOnPayroll"),
      overtimeInCash: sum(rows, "overtimeInCash"),
      bonus: sum(rows, "bonus"),
      noticePay: sum(rows, "noticePay"),
      accruedLeavePay: sum(rows, "accruedLeavePay"),
      terminationCompensation: sum(rows, "terminationCompensation"),
      otherDeductions: sum(rows, "advanceRepayment"),
      yearlyRent: employee.rent.proof ? employee.rent.yearlyRent : 0,
      inPension: employee.pensionEligible,
      inNhf: employee.nhfConsent,
      minimumWageApplies: employee.basis === "Full-time",
      ytdBefore: ytd[employee.id] ?? emptyYtd(),
    }, rules);
    lines.push({ employee: structuredClone(employee), period: period.key, workingDays: days, scheduledDays: scheduled, daysPayable, unpaidDays, halfPayDays, ...result });
  }
  return lines;
}

export function createRun(employees: Employee[], inputs: PayrollInputRow[], period: typeof PERIOD, actorId: string, at: string, ytd: Record<string, YearToDate> = {}, version = 1, supersedesId?: string, leave: Record<string, { unpaid: number; halfPay: number }> = {}): PayRun {
  return {
    id: `run-${period.key}-v${version}`,
    companyId: "kolanut-mills",
    period: { ...period },
    version,
    supersedesId,
    status: "Calculated",
    lines: runPayroll(employees, inputs, period, leave, ytd),
    inputs: structuredClone(inputs.filter((row) => row.period === period.key)),
    rules: rulesFor(period.end),
    preparedBy: actorId,
    reasons: {},
    createdAt: at,
    paymentBatches: [],
    remittances: { paye: "Calculated", pension: "Calculated", nhf: "Calculated", nsitf: "Calculated", itf: "Calculated" },
  };
}

export function openingYtd(employees: Employee[]): Record<string, YearToDate> {
  const out: Record<string, YearToDate> = {};
  for (const employee of employees) {
    const months = Math.max(0, Math.min(11, (2026 - Number(employee.startDate.slice(0, 4))) * 12 + 11 - Number(employee.startDate.slice(5, 7))));
    const salary = employee.previousSalary ?? employee.salary;
    const gross = totalSalary(salary) * months;
    const pensionBase = (salary.basic + salary.housing + salary.transport) * months;
    const pension = employee.pensionEligible ? Math.round(pensionBase * 0.08) : 0;
    const nhf = employee.nhfConsent ? Math.round(salary.basic * months * 0.025) : 0;
    const rentRelief = employee.rent.proof ? Math.round(Math.min(employee.rent.yearlyRent * 0.2, 50_000_000) / 12 * months) : 0;
    const chargeable = Math.max(0, gross - pension - nhf - rentRelief);
    out[employee.id] = { gross, pension, nhf, rentRelief, chargeable, paye: 0 };
  }
  return out;
}

export function ytdAfterRun(run: PayRun): Record<string, YearToDate> {
  return Object.fromEntries(run.lines.map((line) => [line.employee.id, line.ytdAfter]));
}

export function totals(lines: PayLine[]) {
  const t = { people: lines.length, gross: 0, net: 0, bank: 0, paye: 0, pension: 0, employerPension: 0, nsitf: 0, itf: 0, cost: 0, cash: 0, held: 0 };
  for (const l of lines) {
    t.gross += l.gross; t.net += l.net; t.paye += l.paye; t.pension += l.pension;
    t.employerPension += l.employerPension; t.nsitf += l.nsitf; t.itf += l.itf; t.cost += l.employerCost;
    t.cash += l.net - l.bankTransfer;
    if (isHeld(l.employee)) t.held += l.bankTransfer; else t.bank += l.bankTransfer;
  }
  return t;
}

export const isHeld = (employee: Employee) => Boolean(employee.payOnHold) || !employee.account || !employee.bank || !employee.bankVerifiedAt;

export interface Check { id: string; title: string; why: string; employees: Employee[]; mustDecide?: boolean }
export function payrollChecks(lines: PayLine[]): Check[] {
  const pick = (predicate: (line: PayLine) => boolean) => lines.filter(predicate).map((line) => line.employee);
  const accounts = new Map<string, number>();
  for (const line of lines) if (line.employee.account && line.employee.bank) {
    const key = `${line.employee.bank}|${line.employee.account}`;
    accounts.set(key, (accounts.get(key) ?? 0) + 1);
  }
  const cash = new Set(lines.filter((line) => line.overtime > 0 && line.bankTransfer < line.net).map((line) => line.employee.id));
  return [
    { id: "minimum", title: "Paid less than the full-time minimum wage", why: "Record the reviewed reason. Management acceptance does not itself create a legal exemption.", employees: pick((line) => line.belowMinimumWage), mustDecide: true },
    { id: "shared", title: "Same bank and account used by two employees", why: "Check for a typing mistake or duplicate payment destination.", employees: pick((line) => (accounts.get(`${line.employee.bank}|${line.employee.account}`) ?? 0) > 1) },
    { id: "third", title: "Deductions above one third of pay", why: "Review the deduction and advance-recovery rules before submission.", employees: pick((line) => line.overDeductionLimit), mustDecide: true },
    { id: "left", title: "Final pay on hold", why: "Release only after final dues, identity and bank details have been checked.", employees: pick((line) => Boolean(line.employee.payOnHold)) },
    { id: "bank", title: "Bank details missing or unverified", why: "The employee is excluded from payment until bank details are complete and independently verified.", employees: pick((line) => !line.employee.account || !line.employee.bank || !line.employee.bankVerifiedAt) },
    { id: "cash", title: "Overtime already paid in cash", why: "It is taxed and shown on the payslip but excluded from the bank transfer.", employees: pick((line) => cash.has(line.employee.id)) },
    { id: "changed", title: "Salary changed since the previous run", why: "Confirm every change was approved.", employees: pick((line) => Boolean(line.employee.previousSalary)) },
    { id: "pension", title: "Eligible employee has no pension number", why: "Contributions remain outstanding until valid pension details are available.", employees: pick((line) => line.pension > 0 && !line.employee.pensionPin) },
    { id: "tax", title: "Tax ID missing", why: "Capture the employee Tax ID for compliance records.", employees: pick((line) => !line.employee.taxId) },
    { id: "terms", title: "Over three months without written terms", why: "Written terms are overdue.", employees: pick((line) => line.employee.status === "Active" && termsOverdue(line.employee)) },
  ].filter((check) => check.employees.length);
}

export const termsOverdue = (employee: Employee) => !employee.writtenTerms && daysBetween(employee.startDate, TODAY) > 90;

export function paymentInstructions(run: PayRun, currentEmployees: Employee[]) {
  const current = new Map(currentEmployees.map((employee) => [employee.id, employee]));
  return run.lines.filter((line) => line.bankTransfer > 0).map((line) => {
    const employee = current.get(line.employee.id) ?? line.employee;
    return { employee, amount: line.bankTransfer, held: isHeld(employee) };
  });
}

export function newPaymentBatch(run: PayRun, currentEmployees: Employee[], actorId: string, at: string): PaymentBatch {
  const payable = paymentInstructions(run, currentEmployees).filter((row) => !row.held);
  return {
    id: `${run.id}-payment-${run.paymentBatches.length + 1}`,
    status: "Exported",
    filename: `bank-${run.period.key}-v${run.version}-${run.paymentBatches.length + 1}.csv`,
    rows: payable.length,
    total: sumMoney(payable.map((row) => row.amount)),
    createdAt: at,
    createdBy: actorId,
    updatedAt: at,
  };
}

export function bankCsv(run: PayRun, currentEmployees: Employee[], batch: PaymentBatch) {
  const rows = paymentInstructions(run, currentEmployees).filter((row) => !row.held).map((row) => [row.employee.id, row.employee.name, row.employee.bank ?? "", row.employee.account ?? "", csvMoney(row.amount)]);
  return { head: ["employee_id", "name", "bank", "account", "amount"], rows, filename: batch.filename };
}
