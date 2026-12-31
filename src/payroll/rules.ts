import { ngn, type Money } from "./money";

/** Effective-dated prototype rules. Historical runs retain the complete set used. */
export interface TaxBand {
  width: Money | null;
  rate: number;
}

export interface RuleSet {
  effectiveFrom: string;
  countryCode: "NG";
  currency: "NGN";
  minorUnits: 2;
  source: string;
  withholdingMethod: "Monthly annualisation";
  minimumWage: Money;
  taxBands: TaxBand[];
  rentReliefRate: number;
  rentReliefCap: Money;
  pensionEmployee: number;
  pensionEmployer: number;
  nsitf: number;
  itf: number;
  nhf: number;
  maxDeductionShare: number;
  lossOfEmploymentExempt: Money;
}

export const RULES: RuleSet[] = [
  {
    effectiveFrom: "2026-01-01",
    countryCode: "NG",
    currency: "NGN",
    minorUnits: 2,
    source: "Nigeria Tax Act 2025 and JRB Personal Income Tax Guidelines 2026; prototype rulebook pending specialist sign-off",
    withholdingMethod: "Monthly annualisation",
    minimumWage: ngn(70_000),
    taxBands: [
      { width: ngn(800_000), rate: 0 },
      { width: ngn(2_200_000), rate: 0.15 },
      { width: ngn(9_000_000), rate: 0.18 },
      { width: ngn(13_000_000), rate: 0.21 },
      { width: ngn(25_000_000), rate: 0.23 },
      { width: null, rate: 0.25 },
    ],
    rentReliefRate: 0.2,
    rentReliefCap: ngn(500_000),
    pensionEmployee: 0.08,
    pensionEmployer: 0.1,
    nsitf: 0.01,
    itf: 0.01,
    nhf: 0.025,
    maxDeductionShare: 1 / 3,
    lossOfEmploymentExempt: ngn(50_000_000),
  },
];

export function rulesFor(date: string): RuleSet {
  const match = RULES.filter((r) => r.effectiveFrom <= date).at(-1);
  if (!match) throw new Error(`No payroll rules cover ${date}`);
  return { ...match, taxBands: match.taxBands.map((band) => ({ ...band })) };
}
