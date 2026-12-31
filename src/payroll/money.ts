export type Money = number;

export const CURRENCY = "NGN";
export const MINOR_UNITS = 2;
export const KOBO_PER_NAIRA = 100;

export function fromMajor(value: number): Money {
  if (!Number.isFinite(value)) throw new Error("Money must be a finite number");
  return Math.round(value * KOBO_PER_NAIRA);
}

export const ngn = fromMajor;
export const toMajor = (value: Money) => value / KOBO_PER_NAIRA;
export const roundMoney = (value: number): Money => {
  if (!Number.isFinite(value)) throw new Error("Money must be a finite number");
  return Math.round(value);
};
export const rateOf = (value: Money, rate: number): Money => roundMoney(value * rate);
export const csvMoney = (value: Money) => toMajor(value).toFixed(MINOR_UNITS);
export const sumMoney = (values: Money[]) => values.reduce((sum, value) => sum + value, 0);

export function assertMoney(value: Money, label: string, allowNegative = false) {
  if (!Number.isSafeInteger(value) || (!allowNegative && value < 0)) throw new Error(`${label} is not a valid monetary amount`);
  return value;
}
