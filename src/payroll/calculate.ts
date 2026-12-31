import { emptySalary, totalSalary, type Salary } from "../data/types";
import { rateOf, roundMoney, sumMoney, type Money } from "./money";
import type { RuleSet, TaxBand } from "./rules";

export interface YearToDate {
  gross: Money;
  pension: Money;
  nhf: Money;
  rentRelief: Money;
  chargeable: Money;
  paye: Money;
}

export const emptyYtd = (): YearToDate => ({ gross: 0, pension: 0, nhf: 0, rentRelief: 0, chargeable: 0, paye: 0 });

export interface PayInput {
  salary: Salary;
  workingDays: number;
  daysPayable: number;
  overtimeOnPayroll: Money;
  overtimeInCash: Money;
  bonus: Money;
  noticePay: Money;
  accruedLeavePay: Money;
  terminationCompensation: Money;
  otherDeductions: Money;
  yearlyRent: Money;
  inPension: boolean;
  inNhf: boolean;
  minimumWageApplies: boolean;
  ytdBefore: YearToDate;
  previousEmployment?: YearToDate;
}

export interface PayResult {
  fixedSalary: Salary;
  fixedPay: Money;
  pensionBase: Money;
  nhfBase: Money;
  overtime: Money;
  bonus: Money;
  noticePay: Money;
  accruedLeavePay: Money;
  terminationCompensation: Money;
  gross: Money;
  pension: Money;
  nhf: Money;
  payeOnFixed: Money;
  payeOnOvertime: Money;
  payeOnTermination: Money;
  paye: Money;
  otherDeductions: Money;
  net: Money;
  bankTransfer: Money;
  employerPension: Money;
  nsitf: Money;
  itf: Money;
  employerCost: Money;
  yearlyChargeable: Money;
  rentRelief: Money;
  minimumWageExempt: boolean;
  belowMinimumWage: boolean;
  overDeductionLimit: boolean;
  ytdBefore: YearToDate;
  ytdAfter: YearToDate;
  annualReconciliationVariance: Money;
}

const prorate = (salary: Salary, payable: number, working: number): Salary => ({
  basic: roundMoney(salary.basic * payable / working),
  housing: roundMoney(salary.housing * payable / working),
  transport: roundMoney(salary.transport * payable / working),
  other: roundMoney(salary.other * payable / working),
});

export function yearlyTax(chargeable: Money, bands: TaxBand[]): Money {
  let left = Math.max(0, chargeable);
  let tax = 0;
  for (const band of bands) {
    const slice = band.width === null ? left : Math.min(left, band.width);
    tax += slice * band.rate;
    left -= slice;
    if (left <= 0) break;
  }
  return roundMoney(tax);
}

function validateInput(input: PayInput) {
  if (!Number.isInteger(input.workingDays) || input.workingDays <= 0) throw new Error("Working days must be greater than zero");
  if (!Number.isFinite(input.daysPayable) || input.daysPayable < 0 || input.daysPayable > input.workingDays) throw new Error("Payable days must be within the pay period");
  const amounts = [
    ...Object.values(input.salary), input.overtimeOnPayroll, input.overtimeInCash, input.bonus,
    input.noticePay, input.accruedLeavePay, input.terminationCompensation, input.otherDeductions, input.yearlyRent,
  ];
  if (amounts.some((value) => !Number.isSafeInteger(value) || value < 0)) throw new Error("Payroll amounts must be non-negative integer minor units");
}

export function calculatePay(input: PayInput, rules: RuleSet): PayResult {
  validateInput(input);
  const fixedSalary = prorate(input.salary, input.daysPayable, input.workingDays);
  const fixedPay = totalSalary(fixedSalary);
  const pensionBase = fixedSalary.basic + fixedSalary.housing + fixedSalary.transport;
  const nhfBase = fixedSalary.basic;
  const overtime = input.overtimeOnPayroll + input.overtimeInCash;
  const additions = overtime + input.bonus + input.noticePay + input.accruedLeavePay;
  const gross = fixedPay + additions + input.terminationCompensation;
  const pension = input.inPension ? rateOf(pensionBase, rules.pensionEmployee) : 0;
  const nhf = input.inNhf ? rateOf(nhfBase, rules.nhf) : 0;
  const rentRelief = Math.min(rateOf(input.yearlyRent, rules.rentReliefRate), rules.rentReliefCap);
  const monthlyRentRelief = roundMoney(rentRelief / 12);

  // This is the explicitly selected prototype withholding policy, not cumulative tax advice.
  const yearlyChargeable = Math.max(0, (fixedPay - pension - nhf) * 12 - rentRelief);
  const minimumWageExempt = totalSalary(input.salary) <= rules.minimumWage;
  const baseTax = yearlyTax(yearlyChargeable, rules.taxBands);
  const payeOnFixed = minimumWageExempt ? 0 : roundMoney(baseTax / 12);
  const payeOnOvertime = minimumWageExempt ? 0 : Math.max(0, yearlyTax(yearlyChargeable + additions, rules.taxBands) - baseTax);
  const taxableTermination = Math.max(0, input.terminationCompensation - rules.lossOfEmploymentExempt);
  const payeOnTermination = minimumWageExempt ? 0 : Math.max(0, yearlyTax(yearlyChargeable + additions + taxableTermination, rules.taxBands) - yearlyTax(yearlyChargeable + additions, rules.taxBands));
  const paye = payeOnFixed + payeOnOvertime + payeOnTermination;
  const net = gross - pension - nhf - paye - input.otherDeductions;
  const bankTransfer = net - input.overtimeInCash;
  if (net < 0 || bankTransfer < 0) throw new Error("Net pay and bank transfer cannot be negative");

  const employerPension = input.inPension ? rateOf(pensionBase, rules.pensionEmployer) : 0;
  const nsitf = rateOf(gross, rules.nsitf);
  const itf = rateOf(gross, rules.itf);
  const ytdBefore = { ...emptyYtd(), ...input.ytdBefore };
  const ytdAfter: YearToDate = {
    gross: ytdBefore.gross + gross,
    pension: ytdBefore.pension + pension,
    nhf: ytdBefore.nhf + nhf,
    rentRelief: ytdBefore.rentRelief + monthlyRentRelief,
    chargeable: 0,
    paye: ytdBefore.paye + paye,
  };
  ytdAfter.chargeable = Math.max(0, ytdAfter.gross - ytdAfter.pension - ytdAfter.nhf - ytdAfter.rentRelief);
  const previous = input.previousEmployment ?? emptyYtd();
  const annualChargeable = ytdAfter.chargeable + previous.chargeable;
  const annualPaye = ytdAfter.paye + previous.paye;

  return {
    fixedSalary,
    fixedPay,
    pensionBase,
    nhfBase,
    overtime,
    bonus: input.bonus,
    noticePay: input.noticePay,
    accruedLeavePay: input.accruedLeavePay,
    terminationCompensation: input.terminationCompensation,
    gross,
    pension,
    nhf,
    payeOnFixed,
    payeOnOvertime,
    payeOnTermination,
    paye,
    otherDeductions: input.otherDeductions,
    net,
    bankTransfer,
    employerPension,
    nsitf,
    itf,
    employerCost: gross + employerPension + nsitf + itf,
    yearlyChargeable,
    rentRelief,
    minimumWageExempt,
    belowMinimumWage: input.minimumWageApplies && totalSalary(input.salary) < rules.minimumWage,
    overDeductionLimit: gross - net > rateOf(gross, rules.maxDeductionShare),
    ytdBefore,
    ytdAfter,
    annualReconciliationVariance: yearlyTax(annualChargeable, rules.taxBands) - annualPaye,
  };
}

export const totalResults = (values: Money[]) => sumMoney(values);
export { emptySalary };
