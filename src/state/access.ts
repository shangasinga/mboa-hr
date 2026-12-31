import type { Letter } from "../core/letters";
import type { Employee } from "../data/types";
import { may, type RoleTable, type User } from "./permissions";

interface AccessState { user: User; roles: RoleTable }
export const canSeeRawPayment = (state: AccessState) => may(state, "Download payment files");
export const canSeePrivate = (state: AccessState) => may(state, "See private details");
export const canSeePay = (state: AccessState, employeeId?: string) => may(state, "See pay") || may(state, "See company payroll") || state.user.employeeId === employeeId;

export function maskedAccount(state: AccessState, employee: Employee) {
  if (canSeeRawPayment(state)) return employee.account ?? "Missing";
  return employee.account ? `••••${employee.account.slice(-2)}` : "Missing";
}

export function maskedPensionPin(state: AccessState, employee: Employee) {
  if (canSeeRawPayment(state)) return employee.pensionPin ?? "Missing";
  return employee.pensionPin ? "Restricted" : "Missing";
}

export function visibleLetters<T extends Letter>(state: AccessState, letters: T[], employeeId?: string) {
  return letters.filter((letter) => !letter.hasPay || canSeePay(state, employeeId ?? letter.employeeId));
}
