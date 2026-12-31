import { TODAY } from "../data/dates";
import type { Employee, EmploymentEpisode } from "../data/types";
import type { Org } from "./people";

export interface Duration {
  years: number;
  months: number;
  days: number;
  totalDays: number;
}

const DAY = 86_400_000;
const ZERO: Duration = { years: 0, months: 0, days: 0, totalDays: 0 };
const utc = (value: string): number | undefined => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const time = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value ? time : undefined;
};
const date = (time: number) => new Date(time).toISOString().slice(0, 10);
const daysInMonth = (year: number, month: number) => new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
const addDuration = (a: Duration, b: Duration): Duration => ({ years: a.years + b.years, months: a.months + b.months, days: a.days + b.days, totalDays: a.totalDays + b.totalDays });

export function durationBetween(startDate: string, endDate: string): Duration {
  const start = utc(startDate), end = utc(endDate);
  if (start === undefined || end === undefined || end < start) return { ...ZERO };
  const from = new Date(start), to = new Date(end);
  let monthCount = (to.getUTCFullYear() - from.getUTCFullYear()) * 12 + to.getUTCMonth() - from.getUTCMonth();
  const plusMonths = (count: number) => {
    const year = from.getUTCFullYear() + Math.floor((from.getUTCMonth() + count) / 12);
    const month = (from.getUTCMonth() + count) % 12;
    return Date.UTC(year, month, Math.min(from.getUTCDate(), daysInMonth(year, month)));
  };
  if (plusMonths(monthCount) > end) monthCount -= 1;
  const monthsStart = plusMonths(monthCount);
  const years = Math.floor(monthCount / 12), months = monthCount % 12;
  const days = Math.round((end - monthsStart) / DAY);
  return { years, months, days, totalDays: Math.round((end - start) / DAY) };
}

export function formatDuration(duration: Duration): string {
  const parts = [
    duration.years ? `${duration.years} ${duration.years === 1 ? "year" : "years"}` : "",
    duration.months ? `${duration.months} ${duration.months === 1 ? "month" : "months"}` : "",
    duration.days ? `${duration.days} ${duration.days === 1 ? "day" : "days"}` : "",
  ].filter(Boolean);
  return parts.join(", ") || "0 days";
}

const serviceEnd = (employee: Employee, asOf: string) => employee.exitDate && employee.exitDate < asOf ? employee.exitDate : asOf;
const episodeDuration = (episode: EmploymentEpisode, asOf: string) => durationBetween(episode.startDate, episode.exitDate < asOf ? episode.exitDate : asOf);

export function tenure(employee: Employee, asOf = TODAY): Duration {
  return durationBetween(employee.startDate, serviceEnd(employee, asOf));
}

export function accumulatedService(employee: Employee, asOf = TODAY): Duration {
  const total = employee.employmentHistory.reduce((sum, episode) => addDuration(sum, episodeDuration(episode, asOf)), tenure(employee, asOf));
  const years = total.years + Math.floor(total.months / 12);
  return { ...total, years, months: total.months % 12 };
}

export function currentPositionStart(employee: Employee, asOf = TODAY): string {
  const end = serviceEnd(employee, asOf);
  const current = (employee.workHistory ?? [])
    .map((entry, index) => ({ entry, index }))
    .filter(({ entry }) => entry.changeType !== "Exit" && entry.effectiveDate <= end)
    .sort((a, b) => a.entry.effectiveDate.localeCompare(b.entry.effectiveDate) || a.index - b.index)
    .at(-1)?.entry;
  return current?.effectiveDate ?? employee.startDate;
}

export function timeInCurrentPosition(employee: Employee, asOf = TODAY): Duration {
  return durationBetween(currentPositionStart(employee, asOf), serviceEnd(employee, asOf));
}

export function workAnniversary(employee: Employee, year: number): string {
  const [sourceYear, month, day] = employee.serviceDate.split("-").map(Number);
  if (!Number.isInteger(year) || !sourceYear || !month || !day) return "";
  const lastDay = daysInMonth(year, month - 1);
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(Math.min(day, lastDay)).padStart(2, "0")}`;
}

export function nextWorkAnniversary(employee: Employee, asOf = TODAY): string {
  let year = Number(asOf.slice(0, 4));
  if (!Number.isInteger(year) || !utc(asOf)) return "";
  let anniversary = workAnniversary(employee, year);
  if (!anniversary || anniversary < asOf || anniversary <= employee.serviceDate) anniversary = workAnniversary(employee, ++year);
  return anniversary;
}

export interface ReportCounts { direct: number; indirect: number; total: number }
export function reportCounts(org: Pick<Org, "reports" | "below">, employeeId: string): ReportCounts {
  const direct = org.reports(employeeId).length;
  const total = org.below(employeeId).size;
  return { direct, indirect: Math.max(0, total - direct), total };
}

export const directReportCount = (org: Pick<Org, "reports" | "below">, employeeId: string) => reportCounts(org, employeeId).direct;
export const indirectReportCount = (org: Pick<Org, "reports" | "below">, employeeId: string) => reportCounts(org, employeeId).indirect;

export function notProvided(value: string | number | null | undefined): string {
  return value === undefined || value === null || value === "" ? "Not provided" : String(value);
}

export function displayName(employee: Employee): string {
  return employee.profile?.name?.displayName || employee.profile?.name?.fullName || employee.name;
}

export function calendarDate(value: string): string {
  const time = utc(value);
  return time === undefined ? "" : date(time);
}
