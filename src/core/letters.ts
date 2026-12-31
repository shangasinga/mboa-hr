import { TODAY, showDate } from "../data/dates";
import { COMPANY, IDS } from "../data/seed";
import { salaryFromTotal, type Employee, type Move, type Salary } from "../data/types";
import { ngn, toMajor } from "../payroll/money";
import type { Org } from "./people";

export type LetterKind = "Employment" | "Salary review" | "Promotion" | "Transfer" | "Confirmation" | "Commendation" | "Warning" | "Other";
export interface Letter {
  id: string;
  employeeId: string;
  kind: LetterKind;
  date: string;
  title: string;
  body: string[];
  signedBy: string;
  /** Holds pay figures, so line managers can't open it. */
  hasPay?: boolean;
  /** Warnings only: the last day the warning counts, and what the employee answered. */
  expires?: string;
  response?: { text: string; on: string };
}

export const warningState = (l: Letter, today = TODAY): "Active" | "Expired" | null => (l.kind !== "Warning" || !l.expires ? null : l.expires >= today ? "Active" : "Expired");

export interface LetterDocument {
  company: { name: string; initials: string; details: string };
  date: string;
  reference: string;
  to: string[];
  greeting: string;
  title: string;
  body: string[];
  signedBy: string;
  response?: string;
}

/** One layout for the screen and the PDF, so the two always say the same. */
export function letterDocument(l: Letter, e: Employee, company: { name: string; legalName: string; address: string; country: string; hrEmail: string }): LetterDocument {
  return {
    company: { name: company.legalName || company.name, initials: company.name.split(/\s+/).map((word) => word[0]).join("").slice(0, 2).toUpperCase(), details: [company.address, company.country, company.hrEmail].filter(Boolean).join("  |  ") },
    date: showDate(l.date), reference: `${l.employeeId}/${l.id.replace(`-${l.employeeId}`, "").toUpperCase()}`,
    to: [e.name, `Employee ID: ${e.id}`, `${e.role}, ${e.department}`, e.site],
    greeting: `Dear ${e.name},`, title: l.title,
    body: [...l.body, ...(l.expires ? [`This warning stays on your record until ${showDate(l.expires)}. You may send HR a written response.`] : [])],
    signedBy: l.signedBy, response: l.response && `${l.response.text} (${showDate(l.response.on)})`,
  };
}

const naira = (salary: Salary) => `₦${toMajor(salary.basic + salary.housing + salary.transport + salary.other).toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const SIGNER = "Ronke Adebayo, HR manager";
type Draft = Omit<Letter, "id">;

export function payLetter(e: Employee, from: Salary, to: Salary, effective: string, reason: string, date = TODAY): Draft {
  const promoted = reason === "Promotion";
  return {
    employeeId: e.id, kind: promoted ? "Promotion" : "Salary review", date, hasPay: true, signedBy: SIGNER,
    title: promoted ? "Your promotion and new salary" : "Your salary review",
    body: [`From ${showDate(effective)}, your gross monthly salary changes from ${naira(from)} to ${naira(to)}.`, `Reason: ${reason.toLowerCase()}.`, "Tax, pension and other legal deductions are taken from the gross amount. All other terms of your employment stay the same.", "Thank you for your work."],
  };
}

export function transferLetter(e: Employee, move: Move, effective: string, reason: string, org: Org, date = TODAY): Draft {
  const manager = org.get(move.managerId)?.name ?? "to be confirmed";
  const changes = [["Department", e.department, move.department], ["Site", e.site, move.site], ["Designation", e.role, move.role], ["Line manager", org.get(e.managerId)?.name ?? "None", manager]].filter(([, a, b]) => a !== b);
  return {
    employeeId: e.id, kind: "Transfer", date, signedBy: SIGNER, title: `Your transfer to ${move.department === e.department ? move.site : move.department}`,
    body: [`This letter confirms your transfer from ${showDate(effective)}.`, ...changes.map(([k, a, b]) => `${k}: from ${a} to ${b}.`), `Reason: ${reason}.`, "Your salary and length of service are not affected by this move."],
  };
}

/** Everyone with written terms has this letter, so it is worked out instead of stored 5,000 times. */
export function employmentLetter(e: Employee): Letter | null {
  if (!e.writtenTerms) return null;
  return { id: `employment-${e.id}`, employeeId: e.id, kind: "Employment", date: e.startDate, title: "Your employment with us", signedBy: SIGNER, body: [`We confirm your employment with ${COMPANY} from ${showDate(e.startDate)}.`, `Contract type: ${e.type.toLowerCase()}, ${e.basis.toLowerCase()}.`, "Your duties, working hours, leave and notice are set out in the company handbook."] };
}

export function startingLetters(org: Org): Letter[] {
  const peace = org.get(IDS.employee)!, segun = org.get(IDS.supervisor)!, musa = org.get(IDS.casual)!;
  const drafts: Draft[] = [
    payLetter(peace, salaryFromTotal(ngn(115_000)), salaryFromTotal(ngn(125_000)), "2026-01-01", "Yearly pay review", "2025-12-18"),
    { ...transferLetter({ ...peace, department: "Packaging", role: "Packing operator", managerId: undefined }, { department: "Production", site: peace.site, role: peace.role, managerId: segun.id }, "2024-06-03", "Staff needed on the new production line", org, "2024-05-27"), body: ["This letter confirms your transfer from 3 Jun 2024.", "Department: from Packaging to Production.", "Designation: from Packing operator to Machine operator.", "Reason: staff needed on the new production line.", "Your salary and length of service are not affected by this move."] },
    payLetter(segun, salaryFromTotal(ngn(150_000)), salaryFromTotal(ngn(180_000)), "2025-01-01", "Promotion", "2024-12-16"),
    { employeeId: musa.id, kind: "Commendation", date: "2026-11-30", title: "Thank you for your safety report", signedBy: SIGNER, body: ["You reported a loose machine guard on 24 November, and it was repaired the same day.", "Thank you for keeping your colleagues safe."] },
  ];
  return drafts.map((d, i) => ({ ...d, id: `L-${i + 1}` }));
}
