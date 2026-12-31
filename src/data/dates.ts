/** Dates are plain "YYYY-MM-DD" strings, so time zones can't shift a day. */
export const TODAY = "2026-12-31"; // Fixed so the sample month is ready to close.
export const PERIOD = { key: "2026-12", label: "December 2026", start: "2026-12-01", end: "2026-12-31" };
export const LAST_PERIOD = { key: "2026-11", label: "November 2026", start: "2026-11-01", end: "2026-11-30" };

const ms = (d: string) => Date.parse(`${d}T00:00:00Z`);
export const addDays = (d: string, n: number) => new Date(ms(d) + n * 864e5).toISOString().slice(0, 10);
export const daysBetween = (a: string, b: string) => Math.round((ms(b) - ms(a)) / 864e5);
export const isSunday = (d: string) => new Date(ms(d)).getUTCDay() === 0;

export const monthStart = (month: string) => `${month}-01`;
export function addMonths(month: string, n: number): string {
  const [year, mon] = month.split("-").map(Number);
  return new Date(Date.UTC(year, mon - 1 + n, 1)).toISOString().slice(0, 7);
}
export const monthEnd = (month: string) => addDays(monthStart(addMonths(month, 1)), -1);

export function workingDays(start: string, end: string): string[] {
  const out: string[] = [];
  for (let d = start; d <= end; d = addDays(d, 1)) if (!isSunday(d)) out.push(d);
  return out;
}

export function isDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(ms(value)) && addDays(value, 0) === value;
}

const fmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const monthFmt = new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
export const showDate = (d?: string) => (d ? fmt.format(ms(d)) : "Missing");
export const showMonth = (month: string) => monthFmt.format(ms(monthStart(month)));
