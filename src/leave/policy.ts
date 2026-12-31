import { addDays, daysBetween, isSunday } from "../data/dates";
import type { Employee, EmployeeType } from "../data/types";

export type LeaveId = "annual" | "sick" | "extended-sick" | "maternity" | "paternity" | "marriage" | "bereavement" | "unpaid";

export interface LegalMinimum {
  days: number;
  pay: number;
  source: string;
  /** Maximum service wait before the leave itself becomes available. */
  maxAfterMonths?: number;
  under16Days?: number;
  /** Service required for statutory pay, which need not delay the leave itself. */
  payAfterMonths?: number;
}

/** One leave type. Days and pay are company settings; legalMinimum is a floor nobody can go under. */
export interface LeavePolicy {
  id: LeaveId;
  name: string;
  days: Record<EmployeeType, number>;
  /** Working days skip Sundays and public holidays. Calendar days count everything. */
  unit: "working" | "calendar";
  /** Share of normal pay during leave: 1 is full pay, 0.5 half pay, 0 unpaid. */
  pay: number;
  afterMonths: number;
  document?: string;
  onlyFor?: "Woman" | "Man";
  carryOver: number;
  legalMinimum?: LegalMinimum;
}

const all = (n: number): Record<EmployeeType, number> => ({ Casual: n, Contract: n, Permanent: n });

export const CARRY_OVER_ENDS = "03-31";
export interface Holiday { date: string; name: string; /** Waiting for the government to announce the date. */ provisional?: boolean }
/** Islamic dates follow the moon, so they are estimates until announced. HR confirms them in Settings. */
export const STARTING_HOLIDAYS: Holiday[] = [
  { date: "2026-12-25", name: "Christmas Day" }, { date: "2026-12-26", name: "Boxing Day" }, { date: "2027-01-01", name: "New Year's Day" },
  { date: "2027-03-10", name: "Eid al-Fitr", provisional: true }, { date: "2027-03-11", name: "Eid al-Fitr, second day", provisional: true },
  { date: "2027-03-26", name: "Good Friday" }, { date: "2027-03-29", name: "Easter Monday" }, { date: "2027-05-01", name: "Workers' Day" },
  { date: "2027-05-17", name: "Eid al-Adha", provisional: true }, { date: "2027-05-18", name: "Eid al-Adha, second day", provisional: true },
  { date: "2027-06-12", name: "Democracy Day" }, { date: "2027-08-14", name: "Eid al-Maulid", provisional: true },
  { date: "2027-10-01", name: "Independence Day" }, { date: "2027-12-25", name: "Christmas Day" }, { date: "2027-12-26", name: "Boxing Day" },
];
export const HOLIDAYS = STARTING_HOLIDAYS.map((holiday) => holiday.date);

/** Starting values for the sample company. Only those with legalMinimum come from the Labour Act. */
export const STARTING_POLICIES: LeavePolicy[] = [
  { id: "annual", name: "Annual leave", days: { Casual: 6, Contract: 12, Permanent: 20 }, unit: "working", pay: 1, afterMonths: 12, carryOver: 5, legalMinimum: { days: 6, pay: 1, source: "Labour Act, s.18", maxAfterMonths: 12, under16Days: 12 } },
  { id: "sick", name: "Sick leave", days: all(12), unit: "working", pay: 1, afterMonths: 0, document: "Medical certificate", carryOver: 0, legalMinimum: { days: 12, pay: 1, source: "Labour Act, s.16", maxAfterMonths: 0 } },
  { id: "extended-sick", name: "Extended sick leave", days: { Casual: 26, Contract: 52, Permanent: 78 }, unit: "working", pay: 0.5, afterMonths: 0, document: "Medical report", carryOver: 0 },
  { id: "maternity", name: "Maternity leave", days: all(84), unit: "calendar", pay: 1, afterMonths: 0, document: "Medical certificate", onlyFor: "Woman", carryOver: 0, legalMinimum: { days: 84, pay: 0.5, source: "Labour Act, s.54", maxAfterMonths: 0, payAfterMonths: 6 } },
  { id: "paternity", name: "Paternity leave", days: { Casual: 5, Contract: 10, Permanent: 10 }, unit: "working", pay: 1, afterMonths: 6, document: "Birth notification", onlyFor: "Man", carryOver: 0 },
  { id: "marriage", name: "Marriage leave", days: { Casual: 3, Contract: 5, Permanent: 5 }, unit: "working", pay: 1, afterMonths: 6, document: "Invitation or certificate", carryOver: 0 },
  { id: "bereavement", name: "Bereavement leave", days: { Casual: 3, Contract: 5, Permanent: 5 }, unit: "working", pay: 1, afterMonths: 0, carryOver: 0 },
  { id: "unpaid", name: "Unpaid leave", days: all(30), unit: "working", pay: 0, afterMonths: 0, carryOver: 0 },
];

export function countDays(from: string, to: string, unit: LeavePolicy["unit"], holidays: readonly string[] = HOLIDAYS): number {
  if (!from || !to || to < from) return 0;
  if (unit === "calendar") return daysBetween(from, to) + 1;
  let n = 0;
  for (let d = from; d <= to; d = addDays(d, 1)) if (!isSunday(d) && !holidays.includes(d)) n++;
  return n;
}

/** Maternity and extended sick leave are taken in full days only. */
export const allowsHalfDay = (p: LeavePolicy) => p.unit === "working" && p.id !== "extended-sick";

export const monthsOfService = (w: Employee, on: string) => {
  const [y1, m1, d1] = w.serviceDate.split("-").map(Number);
  const [y2, m2, d2] = on.split("-").map(Number);
  return (y2 - y1) * 12 + (m2 - m1) - (d2 < d1 ? 1 : 0);
};

const ageOn = (birthDate: string, on: string) => {
  const [y1, m1, d1] = birthDate.split("-").map(Number);
  const [y2, m2, d2] = on.split("-").map(Number);
  return y2 - y1 - (m2 < m1 || (m2 === m1 && d2 < d1) ? 1 : 0);
};

export interface LeaveUse { policy: LeaveId; from: string; to?: string; days: number; waiting?: boolean }

export interface Balance { entitlement: number; carriedIn: number; used: number; waiting: number; left: number }

/** What an employee can still take on a date. The default is the end of the leave year. */
export function balance(policy: LeavePolicy, w: Employee, year: number, uses: LeaveUse[], carriedIn = 0, asOf = `${year}-12-31`): Balance {
  const mine = uses.filter((u) => u.policy === policy.id && u.from.startsWith(String(year)));
  const sum = (waiting: boolean) => mine.filter((u) => Boolean(u.waiting) === waiting).reduce((n, u) => n + u.days, 0);
  const served = monthsOfService(w, `${year}-12-31`) >= policy.afterMonths;
  const under16Days = policy.legalMinimum?.under16Days;
  const minimumDays = under16Days !== undefined && ageOn(w.birthDate, asOf) < 16 ? under16Days : 0;
  const entitlement = served ? Math.max(policy.days[w.type], minimumDays) : 0;
  const carryAvailable = asOf >= `${year}-01-01` && asOf <= `${year}-${CARRY_OVER_ENDS}`;
  const availableCarry = carryAvailable ? carriedIn : 0;
  const used = sum(false), waiting = sum(true);
  return { entitlement, carriedIn: availableCarry, used, waiting, left: Math.max(0, entitlement + availableCarry - used - waiting) };
}

/** Splits unused days at year end into those that move to next year and those above the policy limit. */
export function yearEnd(policy: LeavePolicy, b: Balance) {
  const unused = Math.max(0, b.entitlement + b.carriedIn - b.used - b.waiting);
  const moves = Math.min(unused, policy.carryOver);
  return { moves, lost: unused - moves };
}

export interface LeaveCheck { stops: string[]; warns: string[] }

export function checkRequest(p: LeavePolicy, w: Employee, from: string, to: string, hasDocument: boolean, uses: LeaveUse[], carriedIn = 0, sick?: LeavePolicy, half = false, asOf = from, holidays: readonly string[] = HOLIDAYS): LeaveCheck {
  const stops: string[] = [], warns: string[] = [];
  if (!from || !to) return { stops: ["Choose the first and last day."], warns };
  if (to < from) return { stops: ["The last day is before the first day."], warns };
  if (from.slice(0, 4) !== to.slice(0, 4)) stops.push("Leave can't cross two years. Make one request for each year.");
  if (half && from !== to) stops.push("Half-day leave covers one date. Make a separate request for the other days.");
  const days = half ? countDays(from, from, p.unit, holidays) / 2 : countDays(from, to, p.unit, holidays);
  if (!days) stops.push("There are no working days in these dates.");
  if (p.onlyFor && w.sex !== p.onlyFor) stops.push(`${p.name} isn't available to this employee.`);
  if (monthsOfService(w, from) < p.afterMonths) stops.push(`${p.name} starts after ${p.afterMonths} months of service.`);
  const b = balance(p, w, Number(from.slice(0, 4)), uses, carriedIn, asOf);
  if (days > b.left) stops.push(`Only ${b.left} ${p.unit} days are left. This request needs ${days}.`);
  if (p.id === "extended-sick" && sick && balance(sick, w, Number(from.slice(0, 4)), uses, 0, asOf).left > 0) stops.push("Use the remaining sick leave first.");
  if (p.document && !hasDocument) warns.push(`${p.document} is still needed.`);
  const payAfterMonths = p.legalMinimum?.payAfterMonths;
  if (p.id === "maternity" && payAfterMonths !== undefined && monthsOfService(w, from) < payAfterMonths) warns.push(`Under ${payAfterMonths} months of service, the law doesn't guarantee pay during maternity leave.`);
  if (p.id === "annual" && carriedIn > 0 && asOf > `${from.slice(0, 4)}-${CARRY_OVER_ENDS}`) warns.push(`${carriedIn} carried-over days expired after 31 March.`);
  return { stops, warns };
}

/** Company settings may be more generous than the law, never less. */
export function belowLaw(p: LeavePolicy): string | null {
  if (!p.legalMinimum) return null;
  const { days, pay, source, maxAfterMonths } = p.legalMinimum;
  if (Object.values(p.days).some((d) => d < days)) return `${source} requires at least ${days} days.`;
  if (p.pay < pay) return `${source} requires at least ${pay * 100}% pay.`;
  if (maxAfterMonths !== undefined && p.afterMonths > maxAfterMonths) return `${source} allows a waiting period of at most ${maxAfterMonths} months.`;
  return null;
}
