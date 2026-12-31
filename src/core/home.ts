import { daysBetween } from "../data/dates";
import type { Employee } from "../data/types";

export function nextBirthday(birthDate: string, today: string): string {
  const [, month, day] = birthDate.split("-");
  const year = Number(today.slice(0, 4));
  const forYear = (value: number) => `${value}-${month}-${month === "02" && day === "29" && (value % 4 !== 0 || (value % 100 === 0 && value % 400 !== 0)) ? "28" : day}`;
  let candidate = forYear(year);
  if (candidate < today) candidate = forYear(year + 1);
  return candidate;
}

export function upcomingBirthdays(employees: Employee[], today: string, limit = 6) {
  return employees
    .filter((employee) => employee.status === "Active" && employee.birthDate)
    .map((employee) => ({ employee, date: nextBirthday(employee.birthDate, today), days: daysBetween(today, nextBirthday(employee.birthDate, today)) }))
    .filter((item) => item.days <= 45)
    .sort((a, b) => a.days - b.days || a.employee.name.localeCompare(b.employee.name))
    .slice(0, limit);
}

export function recentHires(employees: Employee[], today: string, limit = 6) {
  return employees
    .filter((employee) => employee.status === "Active" && daysBetween(employee.startDate, today) >= 0 && daysBetween(employee.startDate, today) <= 90)
    .sort((a, b) => b.startDate.localeCompare(a.startDate) || a.name.localeCompare(b.name))
    .slice(0, limit);
}
