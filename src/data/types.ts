import type { HandoverItem } from "../core/final-pay";
import type { LeaveId } from "../leave/policy";
import type { Money } from "../payroll/money";

export type EmployeeType = "Casual" | "Contract" | "Permanent";
export type EmployeeStatus = "Active" | "Left";

export interface Salary {
  basic: Money;
  housing: Money;
  transport: Money;
  other: Money;
}

export const emptySalary = (): Salary => ({ basic: 0, housing: 0, transport: 0, other: 0 });
export const totalSalary = (salary: Salary) => salary.basic + salary.housing + salary.transport + salary.other;
export const scaleSalary = (salary: Salary, factor: number): Salary => ({
  basic: Math.round(salary.basic * factor),
  housing: Math.round(salary.housing * factor),
  transport: Math.round(salary.transport * factor),
  other: Math.round(salary.other * factor),
});

export function salaryFromTotal(total: Money): Salary {
  const basic = Math.round(total * 0.5);
  const housing = Math.round(total * 0.2);
  const transport = Math.round(total * 0.1);
  return { basic, housing, transport, other: total - basic - housing - transport };
}

export interface RentRelief {
  yearlyRent: Money;
  landlord: string;
  landlordTaxId: string;
  propertyAddress: string;
  proof: boolean;
}

export interface EmploymentEpisode {
  startDate: string;
  exitDate: string;
  reason: string;
}

export interface ProfileMetadata {
  name?: {
    prefix?: string;
    firstName?: string;
    middleName?: string;
    lastName?: string;
    fullName?: string;
    displayName?: string;
  };
  personal?: {
    pronouns?: string;
    disabilityStatus?: string;
    veteranStatus?: string;
  };
  contacts?: {
    work?: { email?: string; mobile?: string; phone?: string; skype?: string };
    personal?: { email?: string; mobile?: string; phone?: string; skype?: string };
  };
  identification?: { nationalId?: string; passport?: string; socialSecurity?: string };
  family?: {
    maritalStatus?: string;
    dependants?: number;
    spouse?: { firstName?: string; lastName?: string; gender?: string; birthDate?: string };
  };
  financial?: { accountName?: string; accountType?: string; accountCategory?: string };
  employment?: {
    employmentContract?: string;
    salaryPayType?: string;
    calendar?: string;
    ftePercent?: number;
    weeklyHours?: number;
    fullTimeWorkingPattern?: string;
    personalWorkingPattern?: string;
    actualWorkingPattern?: string;
    nonWorkingDayHours?: number;
    reason?: string;
    changedBy?: string;
    contractEndDate?: string;
  };
}

export type WorkChangeType = "Joined" | "Transfer" | "Rehire" | "Exit";

export interface WorkHistoryEntry {
  effectiveDate: string;
  jobTitle: string;
  reportsTo?: string;
  reportsToName?: string;
  department: string;
  site: string;
  changeType: WorkChangeType;
  reason: string;
  changedBy: string;
  endEffectiveDate?: string;
  subDepartment?: string;
  function?: string;
  workRegion?: string;
  workCountry?: string;
  officeFieldBased?: "Office based" | "Field based";
  sapCodes?: { companyCode?: string; personnelArea?: string; personnelSubarea?: string };
  workLocation?: string;
}

export interface SalaryHistoryEntry {
  effectiveDate: string;
  baseSalary: Money;
  salary: Salary;
  payPeriod: "Monthly" | "Weekly" | "Annual";
  reason: string;
  changedBy: string;
  grade: string;
  increasePercent: number;
}

export interface ExitRecord {
  reason: "Resignation" | "Termination" | "Dismissal" | "Redundancy" | "Retirement" | "Death" | "End of contract" | "Other";
  noticePay: Money;
  accruedLeavePay: Money;
  terminationCompensation: Money;
  outstandingAdvance: Money;
  notes: string;
}

export interface Employee {
  id: string;
  companyId: string;
  name: string;
  phone: string;
  type: EmployeeType;
  role: string;
  site: string;
  team: string;
  salary: Salary;
  previousSalary?: Salary;
  startDate: string;
  serviceDate: string;
  employmentHistory: EmploymentEpisode[];
  exitDate?: string;
  exit?: ExitRecord;
  /** An approved exit whose last working day hasn't come yet. The person still works here. */
  nextExit?: { date: string; exit: ExitRecord };
  handover?: Partial<Record<HandoverItem, { by: string; on: string }>>;
  status: EmployeeStatus;
  payOnHold?: boolean;
  nationality: string;
  taxResident: boolean;
  taxId?: string;
  residenceState: string;
  permitExpiry?: string;
  writtenTerms: boolean;
  pensionEligible: boolean;
  pensionPin?: string;
  pensionAdmin?: string;
  groupLifeCovered: boolean;
  bank?: string;
  account?: string;
  bankVerifiedAt?: string;
  bankVerifiedBy?: string;
  rent: RentRelief;
  nhfConsent: boolean;
  basis: "Full-time" | "Part-time";
  managerId?: string;
  hrbpId?: string;
  nextMove?: Move & { from: string; reason?: string; changedBy?: string };
  nextPay?: { salary: Salary; from: string; reason?: string; changedBy?: string };
  sex: "Woman" | "Man";
  birthDate: string;
  townOfOrigin: string;
  department: string;
  grade: string;
  nextOfKin: { name: string; phone: string };
  documents: Record<DocumentName, boolean>;
  profile?: ProfileMetadata;
  workHistory?: WorkHistoryEntry[];
  salaryHistory?: SalaryHistoryEntry[];
}

export const DOCUMENTS = ["Employment letter", "Identity document", "Guarantor form", "Medical fitness", "Bank confirmation"] as const;
export type DocumentName = (typeof DOCUMENTS)[number];

export interface Move { department: string; site: string; role: string; managerId: string }
export interface Grade { name: string; min: Money; max: Money }

export type ExtraKind =
  | "Overtime, with salary"
  | "Overtime, petty cash"
  | "Bonus"
  | "Advance repayment"
  | "Notice pay"
  | "Accrued leave pay"
  | "Termination compensation";

export interface Extra {
  id: string;
  employeeId: string;
  kind: ExtraKind;
  amount: Money;
  hours?: number;
  note: string;
  period: string;
}

export interface LeaveRequest { employeeId: string; policy: LeaveId; from: string; to: string; days: number; hasDocument: boolean; half?: "Morning" | "Afternoon" }

export interface AuditEntry {
  id: string;
  at: string;
  actorId: string;
  action: string;
  entityId?: string;
  before?: string;
  after?: string;
  when: string;
  who: string;
  what: string;
}
