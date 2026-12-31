import { describe, expect, it } from "vitest";
import { salaryFromTotal } from "../data/types";
import { calculatePay, emptyYtd, yearlyTax, type PayInput } from "./calculate";
import { ngn } from "./money";
import { rulesFor } from "./rules";

const rules = rulesFor("2026-12-31");
const base: PayInput = {
  salary: salaryFromTotal(ngn(100_000)), workingDays: 26, daysPayable: 26,
  overtimeOnPayroll: 0, overtimeInCash: 0, bonus: 0, noticePay: 0, accruedLeavePay: 0, terminationCompensation: 0,
  otherDeductions: 0, yearlyRent: 0, inPension: true, inNhf: false, minimumWageApplies: true, ytdBefore: emptyYtd(),
};

describe("component-based payroll rulebook", () => {
  it("calculates pension on basic, housing and transport rather than total gross", () => {
    const result = calculatePay(base, rules);
    expect(result.pensionBase).toBe(ngn(80_000));
    expect(result.pension).toBe(ngn(6_400));
    expect(result.paye).toBe(ngn(4_040));
    expect(result.net).toBe(ngn(89_560));
    expect(result.bankTransfer).toBe(result.net);
  });

  it("calculates NHF on basic salary only", () => {
    const result = calculatePay({ ...base, inNhf: true }, rules);
    expect(result.nhfBase).toBe(ngn(50_000));
    expect(result.nhf).toBe(ngn(1_250));
  });

  it("keeps below-minimum-wage pay unchanged but flags it", () => {
    const result = calculatePay({ ...base, salary: salaryFromTotal(ngn(30_000)) }, rules);
    expect(result.gross).toBe(ngn(30_000));
    expect(result.paye).toBe(0);
    expect(result.belowMinimumWage).toBe(true);
    expect(result.pension).toBe(ngn(1_920));
  });

  it("does not apply the full-time minimum-wage flag to part-time staff", () => {
    const result = calculatePay({ ...base, salary: salaryFromTotal(ngn(30_000)), minimumWageApplies: false }, rules);
    expect(result.belowMinimumWage).toBe(false);
  });

  it("taxes payroll and cash additions but removes cash from the bank transfer", () => {
    const payroll = calculatePay({ ...base, overtimeOnPayroll: ngn(15_000) }, rules);
    const cash = calculatePay({ ...base, overtimeInCash: ngn(15_000) }, rules);
    expect(payroll.paye).toBe(ngn(6_290));
    expect(cash.paye).toBe(payroll.paye);
    expect(cash.net).toBe(payroll.net);
    expect(cash.bankTransfer).toBe(payroll.bankTransfer - ngn(15_000));
  });

  it("prorates every component using integer minor units", () => {
    const result = calculatePay({ ...base, daysPayable: 18 }, rules);
    expect(result.fixedSalary.basic).toBe(ngn(50_000 * 18 / 26));
    expect(result.fixedPay).toBe(result.fixedSalary.basic + result.fixedSalary.housing + result.fixedSalary.transport + result.fixedSalary.other);
    expect(result.pension).toBe(ngn(4_430.77));
    expect(result.net).toBe(ngn(64_799.99));
  });

  it("carries opening YTD balances into the captured closing balances", () => {
    const ytdBefore = { gross: ngn(200_000), pension: ngn(12_800), nhf: 0, rentRelief: 0, chargeable: ngn(187_200), paye: ngn(8_080) };
    const result = calculatePay({ ...base, ytdBefore }, rules);
    expect(result.ytdAfter.gross).toBe(ngn(300_000));
    expect(result.ytdAfter.paye).toBe(ngn(12_120));
    expect(result.ytdAfter.chargeable).toBe(ngn(280_800));
  });

  it("applies the configured termination-compensation exemption separately", () => {
    const result = calculatePay({ ...base, terminationCompensation: rules.lossOfEmploymentExempt }, rules);
    expect(result.payeOnTermination).toBe(0);
    expect(result.gross).toBe(ngn(100_000) + rules.lossOfEmploymentExempt);
  });

  it("rejects negative net pay and non-finite amounts", () => {
    expect(() => calculatePay({ ...base, otherDeductions: ngn(150_000) }, rules)).toThrow("cannot be negative");
    expect(() => calculatePay({ ...base, salary: { ...base.salary, basic: Number.NaN } }, rules)).toThrow();
    expect(() => calculatePay({ ...base, workingDays: 0 }, rules)).toThrow("Working days");
  });

  it("uses exact tax-band boundaries", () => {
    expect(yearlyTax(ngn(800_000), rules.taxBands)).toBe(0);
    expect(yearlyTax(ngn(800_001), rules.taxBands)).toBe(15);
  });

  it("fails loudly when a period has no rule set", () => {
    expect(() => rulesFor("2025-12-31")).toThrow();
  });
});
