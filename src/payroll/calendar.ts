import type { Employee } from "../data/types";
import { workingDays } from "../data/dates";

/** The pilot pays monthly and uses the company calendar, not daily attendance imports. */
export const scheduledDays = (employee: Employee, period: { start: string; end: string }) => {
  const from = employee.startDate > period.start ? employee.startDate : period.start;
  const to = employee.exitDate && employee.exitDate < period.end ? employee.exitDate : period.end;
  return from > to ? 0 : workingDays(from, to).length;
};

export const payableDays = (employee: Employee, period: { start: string; end: string }, unpaidDays: number, halfPayDays: number) =>
  Math.max(0, scheduledDays(employee, period) - unpaidDays - halfPayDays / 2);
