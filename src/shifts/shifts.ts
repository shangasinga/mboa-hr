import { TODAY, addDays, showDate } from "../data/dates";
import { IDS, SITES } from "../data/seed";
import { totalSalary, type Employee } from "../data/types";
import type { Money } from "../payroll/money";
import type { Approval } from "../state/approvals";

export interface ShiftType { id: string; name: string; start: string; end: string; breakMinutes: number }
export interface CoverOvertime { hours: number; amount: Money; status: "Proposed" | "Approved" | "Rejected" }
export interface ShiftPerson {
  employeeId: string;
  status: "Planned" | "Absent";
  reason?: string;
  coveredBy?: string;
  coverFor?: string;
  overtime?: CoverOvertime;
}
export interface Shift { id: string; date: string; name: string; start: string; end: string; breakMinutes: number; site: string; department: string; needed: number; notes: string; people: ShiftPerson[] }
export type ShiftDraft = Omit<Shift, "people">;
export type SwapStatus = "Waiting for colleague" | "Waiting for manager" | "Approved" | "Declined" | "Withdrawn";
export interface Swap { id: string; shiftId: string; employeeId: string; withShiftId: string; withEmployeeId: string; reason: string; status: SwapStatus; decidedBy?: string }
export interface ShiftRules { minRestHours: number; maxWeeklyHours: number; overtimeFactor: number }

export const ABSENCE_REASONS = ["No contact", "Sick", "Family emergency", "Sent home", "Other"] as const;
/** Company choices, not law. HR can change them on the Shifts page. */
export const STARTING_RULES: ShiftRules = { minRestHours: 11, maxWeeklyHours: 48, overtimeFactor: 1.5 };
export const STARTING_TYPES: ShiftType[] = [
  { id: "type-day", name: "Day", start: "06:00", end: "14:00", breakMinutes: 30 },
  { id: "type-afternoon", name: "Afternoon", start: "14:00", end: "22:00", breakMinutes: 30 },
  { id: "type-night", name: "Night", start: "22:00", end: "06:00", breakMinutes: 30 },
];

const HOUR = 3_600_000;
const at = (date: string, time: string) => Date.parse(`${date}T${time}:00Z`);
/** Start and end as instants. A shift that ends at or before its start finishes the next day. */
export const spanOf = (s: Pick<Shift, "date" | "start" | "end">): [number, number] => {
  const from = at(s.date, s.start), to = at(s.date, s.end);
  return [from, to > from ? to : to + 24 * HOUR];
};
export const hoursOf = (s: Pick<Shift, "date" | "start" | "end" | "breakMinutes">) => { const [from, to] = spanOf(s); return Math.max(0, (to - from) / HOUR - s.breakMinutes / 60); };
export const weekStart = (date: string) => addDays(date, -((new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7));
export const planned = (s: Shift) => s.people.filter((p) => p.status === "Planned");
export const shortBy = (s: Shift) => Math.max(0, s.needed - planned(s).length);
export const describe = (s: Shift) => `${s.name}, ${showDate(s.date)}, ${s.start} to ${s.end}`;

export type ShiftIndex = Map<string, Shift[]>;
/** Shifts each person is expected to work. An absent person is not working, so those are left out. */
export function indexShifts(shifts: Shift[]): ShiftIndex {
  const index: ShiftIndex = new Map();
  for (const shift of shifts) for (const person of planned(shift)) {
    const list = index.get(person.employeeId);
    if (list) list.push(shift); else index.set(person.employeeId, [shift]);
  }
  return index;
}

export interface ShiftContext { index: ShiftIndex; approvals: Approval[]; absentToday: string[]; rules: ShiftRules }
export interface ShiftCheck { stops: string[]; warns: string[] }

/** `stops` make an assignment impossible. `warns` need a person's judgement. */
export function checkAssignment(c: ShiftContext, shift: Omit<Shift, "people" | "needed" | "notes">, e: Employee, ignore: string[] = []): ShiftCheck {
  const stops: string[] = [], warns: string[] = [];
  const lastDay = e.exitDate ?? e.nextExit?.date;
  if (e.status === "Left" && !(lastDay && shift.date <= lastDay)) stops.push("has left the company");
  else if (lastDay && shift.date > lastDay) stops.push(`leaves on ${showDate(lastDay)}`);
  if (shift.date < e.startDate) stops.push(`starts work on ${showDate(e.startDate)}`);
  if (shift.date === TODAY && c.absentToday.includes(e.id)) stops.push("is marked absent today");
  for (const a of c.approvals) {
    if (a.body.kind !== "leave" || a.body.request.employeeId !== e.id || a.body.request.from > shift.date || a.body.request.to < shift.date) continue;
    if (a.status === "Approved") (a.body.request.half ? warns : stops).push(a.body.request.half ? `is on leave for half the day (${a.body.request.half.toLowerCase()})` : "is on approved leave");
    else if (a.status === "Waiting") warns.push("has asked for leave on this day");
  }
  const others = (c.index.get(e.id) ?? []).filter((s) => s.id !== shift.id && !ignore.includes(s.id));
  const [from, to] = spanOf(shift);
  let short = false;
  for (const other of others) {
    const [start, end] = spanOf(other);
    if (start < to && end > from) stops.push(`already works ${describe(other)}`);
    else if ((start >= to ? start - to : from - end) < c.rules.minRestHours * HOUR) short = true;
  }
  if (short) warns.push(`would have under ${c.rules.minRestHours} hours of rest between shifts`);
  const week = weekStart(shift.date);
  const hours = others.filter((s) => weekStart(s.date) === week).reduce((sum, s) => sum + hoursOf(s), hoursOf(shift));
  if (hours > c.rules.maxWeeklyHours) warns.push(`would work ${+hours.toFixed(1)} hours this week`);
  if (e.site !== shift.site) warns.push(`normally works at ${e.site}`);
  else if (e.department !== shift.department) warns.push(`normally works in ${e.department}`);
  return { stops, warns };
}

export interface Candidate { employee: Employee; check: ShiftCheck; weekHours: number }
/** People at the site who are free, best match first: no warnings, same department, fewest hours that week. */
export function replacementsFor(c: ShiftContext, shift: Shift, employees: Employee[], limit = 6): Candidate[] {
  const here = new Set(shift.people.map((p) => p.employeeId));
  const week = weekStart(shift.date);
  return employees
    .filter((e) => e.status === "Active" && e.site === shift.site && e.department === shift.department && !here.has(e.id) && !/manager|head|supervisor|chief/i.test(e.role))
    .map((employee): Candidate => ({ employee, check: checkAssignment(c, shift, employee), weekHours: (c.index.get(employee.id) ?? []).filter((s) => weekStart(s.date) === week).reduce((sum, s) => sum + hoursOf(s), 0) }))
    .filter((candidate) => !candidate.check.stops.length)
    .sort((a, b) => a.check.warns.length - b.check.warns.length || a.weekHours - b.weekHours || a.employee.name.localeCompare(b.employee.name))
    .slice(0, limit);
}

/** Hourly pay from the monthly gross, times the company's overtime factor. */
export function overtimePay(e: Employee, hours: number, rules: ShiftRules): Money {
  const weekly = e.profile?.employment?.weeklyHours || 48;
  return Math.round(((totalSalary(e.salary) * 12) / 52 / weekly) * hours * rules.overtimeFactor);
}

/** Why a swap can't happen, or null. Each person is checked against the shift they would take over. */
export function swapProblem(c: ShiftContext, shifts: Shift[], swap: Pick<Swap, "shiftId" | "employeeId" | "withShiftId" | "withEmployeeId">, get: (id: string) => Employee | undefined): string | null {
  const a = shifts.find((s) => s.id === swap.shiftId), b = shifts.find((s) => s.id === swap.withShiftId);
  const one = get(swap.employeeId), two = get(swap.withEmployeeId);
  if (!a || !b || !one || !two || a.id === b.id || one.id === two.id) return "One of these shifts no longer exists.";
  if (a.date < TODAY || b.date < TODAY) return "A shift that has passed can't be swapped.";
  const on = (s: Shift, id: string) => planned(s).find((p) => p.employeeId === id);
  if (!on(a, one.id) || !on(b, two.id)) return "One of these people is no longer on the shift.";
  if (on(a, one.id)!.coverFor || on(b, two.id)!.coverFor) return "A cover shift can't be swapped.";
  if (a.people.some((p) => p.employeeId === two.id) || b.people.some((p) => p.employeeId === one.id)) return "One of these people is already on the other shift.";
  const first = checkAssignment(c, b, one, [a.id]).stops[0], second = checkAssignment(c, a, two, [b.id]).stops[0];
  return first ? `${one.name} ${first}.` : second ? `${two.name} ${second}.` : null;
}

/** Missed shifts in a row with no contact, newest first. Three or more suggest the person may have left. */
export function missedInARow(shifts: Shift[], employeeId: string): { since: string; days: number } | null {
  const mine = shifts.filter((s) => s.date <= TODAY && s.people.some((p) => p.employeeId === employeeId)).sort((a, b) => spanOf(b)[0] - spanOf(a)[0]);
  let days = 0, since = "";
  for (const shift of mine) {
    const person = shift.people.find((p) => p.employeeId === employeeId)!;
    if (person.status !== "Absent" || person.reason !== "No contact") break;
    days++; since = shift.date;
  }
  return days >= 3 ? { since, days } : null;
}

/** Two sample weeks for Segun Ojo's production team and one Ikeja packaging group. */
export function makeShifts(employees: Employee[]): Shift[] {
  const out: Shift[] = [];
  const free = (id?: string) => employees.filter((e) => e.status === "Active" && e.managerId === id && e.startDate < "2026-12-01" && !/supervisor|manager/i.test(e.role));
  const team = free(IDS.supervisor).filter((e) => e.id !== IDS.employee && e.id !== IDS.casual);
  const lead = employees.find((e) => e.status === "Active" && e.role === "Packaging supervisor" && e.site === SITES[1].name);
  const [peace, musa] = [IDS.employee, IDS.casual].map((id) => employees.find((e) => e.id === id)!);
  if (!peace || !musa) return out;
  const groups = [[peace, ...team.slice(0, 6)], [musa, ...team.slice(6, 12)], team.slice(12, 18)];
  const plan = (site: string, department: string, type: ShiftType, people: Employee[], date: string, needed: number) => out.push({ id: `S-${out.length + 1}`, date, name: type.name, start: type.start, end: type.end, breakMinutes: type.breakMinutes, site, department, needed, notes: "", people: people.map((e) => ({ employeeId: e.id, status: "Planned" })) });
  for (const [week, monday] of ["2026-12-28", "2027-01-04"].entries()) for (let day = 0; day < 6; day++) {
    const date = addDays(monday, day);
    if (date === "2027-01-01") continue;
    STARTING_TYPES.forEach((type, n) => plan(SITES[0].name, "Production", type, groups[(n + week * 2) % 3], date, 7));
    if (lead) plan(SITES[1].name, "Packaging", STARTING_TYPES[0], free(lead.id).slice(0, 5), date, 5);
  }
  return out;
}
