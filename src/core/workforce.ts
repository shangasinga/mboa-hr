import { TODAY, addDays, addMonths, monthEnd, monthStart } from "../data/dates";
import type { Employee } from "../data/types";
import type { LeaveId } from "../leave/policy";

export interface MonthMove { month: string; opening: number; joined: number; left: number; closing: number; turnover: number }

const spansOf = (e: Employee): [string, string | undefined][] => [...e.employmentHistory.map((x): [string, string] => [x.startDate, x.exitDate]), [e.startDate, e.exitDate]];

/** Joiners, leavers and turnover for each month, from employment dates. Turnover is leavers over the average headcount. */
export function monthlyMoves(employees: Employee[], months = 12, last = TODAY.slice(0, 7)): MonthMove[] {
  const spans = employees.flatMap(spansOf);
  const headcount = (date: string) => spans.filter(([from, to]) => from <= date && (!to || to > date)).length;
  return Array.from({ length: months }, (_, i) => addMonths(last, i - months + 1)).map((month) => {
    const start = monthStart(month), end = monthEnd(month);
    const opening = headcount(addDays(start, -1)), closing = headcount(end);
    const joined = spans.filter(([from]) => from >= start && from <= end).length;
    const left = spans.filter(([, to]) => to && to >= start && to <= end).length;
    const average = (opening + closing) / 2;
    return { month, opening, joined, left, closing, turnover: average ? (left / average) * 100 : 0 };
  });
}

export interface LeaveDay { employeeId: string; policy: LeaveId; days: number }
/** Total days of each leave type for a group of people. */
export function leaveByType(uses: LeaveDay[], people: Set<string>): Partial<Record<LeaveId, number>> {
  const out: Partial<Record<LeaveId, number>> = {};
  for (const use of uses) if (people.has(use.employeeId)) out[use.policy] = (out[use.policy] ?? 0) + use.days;
  return out;
}
