import { addDays, daysBetween } from "../data/dates";
import { totalSalary, type Employee, type ExitRecord } from "../data/types";
import { CARRY_OVER_ENDS, monthsOfService, type LeavePolicy, type LeaveUse } from "../leave/policy";
import type { Money } from "../payroll/money";

/** Six working days a week over 52 weeks, shared across 12 months. */
const DAYS_IN_MONTH = 26;

export interface NoticeRule { label: string; days: number; pay: (monthly: Money) => Money }

/** Labour Act, s.11 minimum notice by length of service. A contract may give more; a specialist must confirm it. */
export function noticeRule(months: number): NoticeRule {
  if (months < 3) return { label: "1 day", days: 1, pay: (monthly) => Math.round(monthly / DAYS_IN_MONTH) };
  if (months < 24) return { label: "1 week", days: 7, pay: (monthly) => Math.round((monthly * 12) / 52) };
  if (months < 60) return { label: "2 weeks", days: 14, pay: (monthly) => Math.round((monthly * 24) / 52) };
  return { label: "1 month", days: 30, pay: (monthly) => monthly };
}

/** Only when the company ends the job early does it owe pay for notice that was not given. */
const COMPANY_OWES_NOTICE: ExitRecord["reason"][] = ["Termination", "Redundancy"];

export interface FinalPay {
  notice: { label: string; requiredDays: number; givenDays: number; shortDays: number; amount: Money; why: string };
  leave: { earned: number; carried: number; used: number; days: number; amount: Money };
}

export function suggestFinalPay({ employee, exitDate, noticeDate, reason, policy, uses, carriedIn = 0 }: { employee: Employee; exitDate: string; noticeDate: string; reason: ExitRecord["reason"]; policy: LeavePolicy; uses: LeaveUse[]; carriedIn?: number }): FinalPay {
  const monthly = totalSalary(employee.salary);
  const inThisJob = { ...employee, serviceDate: employee.startDate };
  const rule = noticeRule(monthsOfService(inThisJob, exitDate));
  const givenDays = Math.max(0, daysBetween(noticeDate, exitDate));
  const shortDays = Math.max(0, rule.days - givenDays);
  const owes = COMPANY_OWES_NOTICE.includes(reason);
  const year = exitDate.slice(0, 4);
  const from = employee.startDate > `${year}-01-01` ? employee.startDate : `${year}-01-01`;
  const months = Math.min(12, Math.max(0, monthsOfService({ ...employee, serviceDate: from }, addDays(exitDate, 1))));
  const earned = (policy.days[employee.type] * months) / 12;
  const used = uses.filter((use) => use.policy === policy.id && !use.waiting && use.from.startsWith(year) && use.from <= exitDate).reduce((sum, use) => sum + use.days, 0);
  // Days carried from last year still count until they expire.
  const carried = exitDate <= `${year}-${CARRY_OVER_ENDS}` ? carriedIn : 0;
  const days = Math.max(0, Math.floor((earned + carried - used) * 2) / 2);
  return {
    notice: {
      label: rule.label, requiredDays: rule.days, givenDays, shortDays,
      amount: owes ? Math.round((rule.pay(monthly) * shortDays) / rule.days) : 0,
      why: !owes ? "The company owes no notice pay for this reason." : shortDays ? `${shortDays} of ${rule.days} days of notice not given.` : "Full notice was given.",
    },
    leave: { earned: Math.round(earned * 10) / 10, carried, used, days, amount: Math.round((monthly / DAYS_IN_MONTH) * days) },
  };
}

export const HANDOVER = [
  { id: "work", name: "Work handed over", required: true },
  { id: "property", name: "Company property returned", required: true },
  { id: "pay", name: "Final pay figures checked", required: true },
  { id: "interview", name: "Exit interview done or declined", required: false },
  { id: "papers", name: "Pension and tax papers given", required: false },
] as const;
export type HandoverItem = (typeof HANDOVER)[number]["id"];

/** What still blocks the final payment. Exits recorded before checklists existed have none. */
export function openHandover(employee: Employee): string[] {
  if (!employee.handover) return [];
  return HANDOVER.filter((item) => item.required && !(employee.exit?.reason === "Death" && item.id !== "pay") && !employee.handover![item.id]).map((item) => item.name);
}
