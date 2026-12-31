import { createContext, useContext, useMemo, useReducer, type Dispatch, type ReactNode } from "react";
import { LAST_PERIOD, PERIOD, TODAY, addDays } from "../data/dates";
import { IDS, SITE_LEADS, gradeFor, makeExtras, makeLeaveRequests, makeLeaveUsed, makePendingInputs, makeReviews, makeEmployees } from "../data/seed";
import { totalSalary, type Employee, type ExitRecord, type Extra, type Salary, type SalaryHistoryEntry, type WorkChangeType, type WorkHistoryEntry } from "../data/types";
import { STARTING_POLICIES, belowLaw, type LeavePolicy, type LeaveUse } from "../leave/policy";
import type { Review } from "../performance/score";
import { legacyGoalsFromObjectives, legacyRatingFromObjectives, validateManagerAssessment, validateSelfAssessment } from "../performance/assessment";
import { ngn } from "../payroll/money";
import { checkMonthlyInputs, emptyInput, rowFromExtra, type InputIssue, type PayrollInputRow } from "../payroll/inputs";
import { rulesFor } from "../payroll/rules";
import { STARTING_RULES, STARTING_TYPES, makeShifts, type Shift, type ShiftRules, type ShiftType, type Swap } from "../shifts/shifts";
import type { GoalPlan } from "../performance/goals";
import { openHandover } from "../core/final-pay";
import { changeMore, mergeInput, type MoreAction } from "./more-actions";
import { KIND_NAMES, approve, awayToday, canUpdateLine, canWithdraw, employeeOf, exitSteps, stepsFor, unpaidLeaveDays, whyNot, type Approval, type ApprovalBody, type Company } from "./approvals";
import { STARTING_SETTINGS, type Settings } from "../settings/defaults";
import { payLetter, startingLetters, transferLetter, type Letter } from "../core/letters";
import { applyMove, buildOrg, passOnReportees, type Org } from "../core/people";
import { createRun, newPaymentBatch, openingYtd, payrollChecks, ytdAfterRun, type PayRun, type PaymentStatus } from "./payrun";
import { STARTING_ROLES, USERS, breaksSeparation, may, userFor, type Permission, type RoleTable, type User } from "./permissions";
import { FAKE_ACTIVATED_AT, FAKE_CONTACT_VERIFIED_AT, FAKE_INVITATION_SENT_AT, accountInvitation, activateInvitation, assignWorkEmail, createDefaultEmployeeUser, employeeAccountContacts, findAccountDuplicate, findContactDuplicate, isInvitationExpired, isValidEmail, isValidPhone, resendInvitation as resendAccountInvitation, updatePersonalContact, verifyAccountContact as verifyContact, type AccountContactKind, type PersonalContactKind } from "./accounts";

export interface PendingInputs { name: string; rows: number; good: PayrollInputRow[]; issues: InputIssue[]; skipped: number }
export interface ApprovedInputs { name: string; period: string; rows: number; by: string }
export interface PossibleExit { employeeId: string; since: string; days: number }

export interface AppState {
  user: User;
  employees: Employee[];
  inputs: PayrollInputRow[];
  pending: PendingInputs | null;
  inputBatches: ApprovedInputs[];
  inputConfirmed: boolean;
  possibleExits: PossibleExit[];
  absentToday: string[];
  users: User[];
  roles: RoleTable;
  settings: Settings;
  leavePolicies: LeavePolicy[];
  leaveTaken: Record<string, LeaveUse[]>;
  approvals: Approval[];
  reviews: Review[];
  letters: Letter[];
  opened: Record<string, string>;
  cycle: { year: number; closed: boolean; selfReviewBy: string; managerBy: string };
  rotation: Record<string, string[]>;
  shiftTypes: ShiftType[];
  shifts: Shift[];
  swaps: Swap[];
  shiftRules: ShiftRules;
  goalPlans: Record<string, GoalPlan>;
  run: PayRun;
  runHistory: PayRun[];
  openingYtd: ReturnType<typeof openingYtd>;
  runError?: string;
  audit: import("../data/types").AuditEntry[];
}

export type Action =
  | { type: "switchUser"; employeeId: string }
  | { type: "setAbsent"; id: string; absent: boolean }
  | { type: "updateLine"; id: string }
  | { type: "saveUsers"; users: User[]; what: string }
  | { type: "saveRoles"; roles: RoleTable; what: string }
  | { type: "saveSettings"; change: Partial<Settings>; what: string }
  | { type: "addEmployees"; employees: Employee[] }
  | { type: "resendInvitation"; userId: string; at?: string }
  | { type: "activateAccount"; userId: string; at?: string }
  | { type: "suspendAccount"; userId: string }
  | { type: "restoreAccount"; userId: string }
  | { type: "verifyAccountContact"; userId: string; contact: AccountContactKind; at?: string }
  | { type: "updateWorkEmail"; userId: string; email: string }
  | { type: "updateAccountContact"; userId: string; contact: PersonalContactKind; value: string; at?: string }
  | { type: "editEmployee"; id: string; change: Partial<Employee>; what: string }
  | MoreAction
  | { type: "completeExit"; id: string }
  | { type: "cancelExit"; id: string }
  | { type: "rehire"; id: string }
  | { type: "stillWorking"; id: string }
  | { type: "loadInputs"; name: string; rows: PayrollInputRow[] }
  | { type: "fixInput"; line: number; row: PayrollInputRow }
  | { type: "skipInput"; line: number }
  | { type: "skipAllInputIssues" }
  | { type: "discardInputs" }
  | { type: "approveInputs" }
  | { type: "confirmInputs" }
  | { type: "addExtra"; extra: Extra }
  | { type: "removeExtra"; id: string }
  | { type: "ask"; body: ApprovalBody }
  | { type: "decide"; id: string; yes: boolean; reason?: string }
  | { type: "withdraw"; id: string }
  | { type: "issueLetter"; letter: Omit<Letter, "id"> }
  | { type: "openLetter"; id: string }
  | { type: "savePolicy"; policy: LeavePolicy }
  | { type: "saveReview"; review: Review }
  | { type: "submitSelfAssessment"; review: Review }
  | { type: "submitManagerAssessment"; review: Review }
  | { type: "saveCycle"; selfReviewBy: string; managerBy: string }
  | { type: "closeCycle" }
  | { type: "setShift"; team: string; week: number; shift: string }
  | { type: "calculate" }
  | { type: "giveReason"; check: string; reason: string }
  | { type: "submitRun" }
  | { type: "approveFinance" }
  | { type: "approveCeo" }
  | { type: "sendBack"; reason: string }
  | { type: "lockRun" }
  | { type: "createCorrection"; supplementary: boolean }
  | { type: "recordPaymentBatch" }
  | { type: "setPaymentStatus"; id: string; status: PaymentStatus }
  | { type: "releasePay"; id: string }
  | { type: "verifyBank"; id: string }
  | { type: "markRemitted"; kind: string };

const timestamp = () => new Date().toISOString();
const draftRun = (version = 1, supersedesId?: string): PayRun => ({
  id: `run-${PERIOD.key}-v${version}`, companyId: "kolanut-mills", period: { ...PERIOD }, version, supersedesId,
  status: "Draft", lines: [], inputs: [], rules: rulesFor(PERIOD.end), reasons: {}, createdAt: timestamp(), paymentBatches: [], remittances: {},
});

function loadInputs(name: string, rows: PayrollInputRow[], employees: Employee[], existing: PayrollInputRow[] = []): PendingInputs {
  const { good, issues } = checkMonthlyInputs(rows, new Map(employees.map((employee) => [employee.id, employee])), PERIOD, existing);
  return { name, rows: rows.length, good, issues, skipped: 0 };
}

function startingApprovals(employees: Employee[]): Approval[] {
  const get = (id?: string) => employees.find((employee) => employee.id === id);
  const leave = makeLeaveRequests(employees).map(({ request, status, reason }, index): Approval => {
    const employee = get(request.employeeId)!;
    return { id: `A-${101 + index}`, body: { kind: "leave", request }, createdBy: employee.name, status, reason, steps: [{ role: "Line manager", by: status === "Waiting" ? undefined : get(employee.managerId)!.name }] };
  });
  const raise = employees.find((employee) => employee.grade === "3 Skilled" && employee.status === "Active" && employee.managerId === IDS.supervisor && totalSalary(employee.salary) < ngn(120_000) && employee.id !== IDS.employee)!;
  const move = employees.find((employee) => employee.status === "Active" && employee.managerId === IDS.supervisor && employee.type !== "Casual" && employee !== raise && employee.id !== IDS.employee)!;
  const target = employees.find((employee) => employee.role === "Packaging supervisor" && employee.site === move.site)!;
  const next = 101 + leave.length;
  return [
    { id: `A-${next}`, body: { kind: "transfer", employeeId: move.id, move: { department: "Packaging", site: move.site, role: "Packing machine operator", managerId: target.id }, effective: "2027-01-01", reason: "New packing line" }, createdBy: "Sani Aliyu", status: "Waiting", steps: [{ role: "Line manager" }, { role: "New line manager" }] },
    { id: `A-${next + 1}`, body: { kind: "pay", employeeId: raise.id, from: raise.salary, to: { ...raise.salary, basic: raise.salary.basic + ngn(15_000) }, effective: "2027-01-01", reason: "Promotion" }, createdBy: "Sani Aliyu", status: "Waiting", steps: [{ role: "Finance head" }, { role: "CEO" }] },
    ...leave,
  ];
}

function workEntry(employee: Employee, changeType: WorkChangeType, effectiveDate: string, reason: string, changedBy: string, managerName?: string): WorkHistoryEntry {
  return {
    effectiveDate,
    jobTitle: employee.role,
    reportsTo: employee.managerId,
    reportsToName: managerName,
    department: employee.department,
    site: employee.site,
    changeType,
    reason,
    changedBy,
    endEffectiveDate: changeType === "Exit" ? effectiveDate : undefined,
    subDepartment: employee.team,
    function: employee.department,
    workRegion: employee.residenceState,
    workCountry: "Nigeria",
    officeFieldBased: ["Production", "Maintenance", "Warehouse"].includes(employee.department) ? "Field based" : "Office based",
    sapCodes: employee.workHistory?.at(-1)?.sapCodes ?? { companyCode: "KM01" },
    workLocation: employee.site,
  };
}

function recordWork(employee: Employee, changeType: WorkChangeType, effectiveDate: string, reason: string, changedBy: string, managerName?: string): Employee {
  const history = employee.workHistory ?? [];
  const lastOpen = history.map((entry, index) => ({ entry, index })).filter(({ entry }) => !entry.endEffectiveDate && entry.changeType !== "Exit" && entry.effectiveDate < effectiveDate).at(-1);
  const closed = lastOpen ? history.map((entry, index) => index === lastOpen.index ? { ...entry, endEffectiveDate: addDays(effectiveDate, -1) } : entry) : history;
  return { ...employee, workHistory: [...closed, workEntry(employee, changeType, effectiveDate, reason, changedBy, managerName)] };
}

function salaryEntry(employee: Employee, salary: Salary, effectiveDate: string, reason: string, changedBy: string): SalaryHistoryEntry {
  const before = totalSalary(employee.salary), baseSalary = totalSalary(salary);
  return { effectiveDate, baseSalary, salary: { ...salary }, payPeriod: "Monthly", reason, changedBy, grade: gradeFor(employee.type, baseSalary), increasePercent: before ? Math.round(((baseSalary - before) / before) * 10_000) / 100 : 0 };
}

function recordSalary(employee: Employee, salary: Salary, effective: string, reason: string, changedBy: string): Employee {
  const history = employee.salaryHistory ?? [];
  const entry = salaryEntry(employee, salary, effective, reason, changedBy);
  if (history.some((item) => item.effectiveDate === effective && item.baseSalary === entry.baseSalary && item.reason === reason)) return employee;
  return { ...employee, salaryHistory: [...history, entry] };
}

function withNewPay(employee: Employee, salary: Salary, effective: string, reason = "Salary change", changedBy = "System"): Employee {
  const recorded = recordSalary(employee, salary, effective, reason, changedBy);
  if (effective > PERIOD.start) return { ...recorded, nextPay: { salary, from: effective, reason, changedBy } };
  return { ...recorded, previousSalary: employee.previousSalary ?? employee.salary, salary, grade: gradeFor(employee.type, totalSalary(salary)), nextPay: undefined };
}

function completeMove(employee: Employee, move: NonNullable<Employee["nextMove"]>, hrbpId: string): Employee {
  const moved = applyMove(employee, move, hrbpId);
  return { ...recordWork(moved, "Transfer", move.from, move.reason ?? "Transfer", move.changedBy ?? "System"), nextMove: undefined };
}

function activateFuture(employee: Employee): Employee {
  let next = employee;
  if (employee.nextPay && employee.nextPay.from <= PERIOD.start) next = withNewPay(next, employee.nextPay.salary, employee.nextPay.from, employee.nextPay.reason, employee.nextPay.changedBy);
  if (next.nextMove && next.nextMove.from <= PERIOD.start) next = completeMove(next, next.nextMove, SITE_LEADS[next.nextMove.site].hrbp);
  return next;
}

export function initialState(): AppState {
  const employees = makeEmployees();
  const before = openingYtd(employees);
  const novemberEmployees = employees.map((employee) => ({ ...employee, salary: employee.previousSalary ?? employee.salary }));
  const november: PayRun = {
    ...createRun(novemberEmployees, [], LAST_PERIOD, IDS.hr, "2026-11-30T10:00:00.000Z", before),
    status: "Locked", financeApprovedBy: IDS.finance, ceoApprovedBy: IDS.ceo,
  };
  const inputs = makeExtras(employees).map((extra, index) => rowFromExtra(extra, index + 2));
  return {
    user: USERS[0], users: USERS, roles: STARTING_ROLES, settings: STARTING_SETTINGS, absentToday: [], employees,
    inputs, pending: loadInputs("monthly-inputs-dec.csv", makePendingInputs(employees), employees, inputs),
    inputBatches: [], inputConfirmed: false, possibleExits: [],
    leavePolicies: STARTING_POLICIES, leaveTaken: makeLeaveUsed(employees), approvals: startingApprovals(employees), reviews: makeReviews(employees),
    letters: startingLetters(buildOrg(employees)), opened: { "L-2": "2024-05-28", "L-3": "2024-12-16" },
    cycle: { year: 2026, selfReviewBy: "2026-12-31", managerBy: "2027-01-15", closed: false },
    rotation: { "Team A": ["Day", "Afternoon", "Night", "Day"], "Team B": ["Afternoon", "Night", "Day", "Afternoon"], "Team C": ["Night", "Day", "Afternoon", "Night"] },
    shiftTypes: STARTING_TYPES, shifts: makeShifts(employees), swaps: [], shiftRules: STARTING_RULES, goalPlans: {},
    run: draftRun(), runHistory: [november], openingYtd: ytdAfterRun(november),
    audit: [{ id: "audit-1", at: "2026-11-30T10:00:00.000Z", actorId: IDS.hr, action: "payroll.locked", entityId: november.id, when: "30 Nov 2026, 10:00", who: "Ronke Adebayo", what: "Locked the November 2026 payroll snapshot" }],
  };
}

export function companyNow(state: AppState): Company {
  const byId = new Map(state.employees.map((employee) => [employee.id, employee]));
  const away = awayToday(state.approvals, state.absentToday, TODAY);
  return { get: (id) => (id ? byId.get(id) : undefined), isAway: (id) => away.has(id) };
}
export const canChangeSettings = (users: User[], roles: RoleTable) => users.some((user) => user.status === "Active" && roles[user.role]?.permissions.includes("Change settings"));

export interface Change { next: Partial<AppState>; log?: string; action?: string; entityId?: string; before?: string; after?: string; affectsPay?: boolean }

/**
 * An approved exit. Before the last working day the person keeps working and keeps access; on it, the
 * job ends, access stops, final pay goes on hold and later shifts are freed.
 */
function applyExit(state: AppState, employee: Employee, date: string, exit: ExitRecord): Change {
  if (date <= TODAY) return completeExit(state, employee, date, exit);
  return { next: { employees: state.employees.map((person) => (person.id === employee.id ? { ...person, nextExit: { date, exit }, handover: {} } : person)) } };
}

function completeExit(state: AppState, employee: Employee, exitDate: string, exit: ExitRecord): Change {
  if (employee.status === "Left") return { next: {} };
  const users = state.users.map((user) => (user.employeeId === employee.id ? { ...user, status: "Suspended" as const } : user));
  if (!canChangeSettings(users, state.roles)) return { next: { runError: "Give another active user access to Settings before recording this exit" } };
  const row = emptyInput(employee.id, exitDate.slice(0, 7), state.inputs.length + 2, "Exit");
  row.noticePay = exit.noticePay; row.accruedLeavePay = exit.accruedLeavePay; row.terminationCompensation = exit.terminationCompensation; row.advanceRepayment = exit.outstandingAdvance; row.note = `Final dues: ${exit.reason}. ${exit.notes}`.trim();
  const hasDues = row.noticePay + row.accruedLeavePay + row.terminationCompensation + row.advanceRepayment > 0;
  const exited = recordWork(employee, "Exit", exitDate, exit.reason, state.user.name, state.employees.find((person) => person.id === employee.managerId)?.name);
  const left: Employee = { ...employee, status: "Left", exitDate, exit, payOnHold: true, nextExit: undefined, nextPay: undefined, nextMove: undefined, handover: employee.handover ?? {}, workHistory: exited.workHistory };
  return {
    next: {
      users, runError: undefined,
      employees: passOnReportees(state.employees.map((person) => (person.id === employee.id ? left : person)), employee.id),
      possibleExits: state.possibleExits.filter((item) => item.employeeId !== employee.id),
      inputs: hasDues ? mergeInput(state.inputs, row) : state.inputs,
      inputConfirmed: false,
      shifts: state.shifts.map((shift) => (shift.date > exitDate && shift.people.some((person) => person.employeeId === employee.id) ? { ...shift, people: shift.people.filter((person) => person.employeeId !== employee.id).map((person) => (person.coveredBy === employee.id ? { ...person, coveredBy: undefined } : person)) } : shift)),
      swaps: state.swaps.map((swap) => (swap.status.startsWith("Waiting") && [swap.employeeId, swap.withEmployeeId].includes(employee.id) ? { ...swap, status: "Withdrawn" as const } : swap)),
    }, log: `${employee.name} left. Access stopped and final pay is on hold`, action: "employee.exited", entityId: employee.id, after: JSON.stringify(exit), affectsPay: true,
  };
}

function duplicateMessage(duplicate: NonNullable<ReturnType<typeof findAccountDuplicate>>): string {
  const target = `${duplicate.employeeId}${duplicate.userId ? ` (${duplicate.userId})` : ""}`;
  return duplicate.kind === "employeeId" ? `Employee ${duplicate.value} already exists` : `This ${duplicate.kind} is already used by ${target}`;
}

function change(state: AppState, action: Action): Change {
  const nameOf = (id: string) => state.employees.find((employee) => employee.id === id)?.name ?? id;
  const editOne = (id: string, values: Partial<Employee>) => state.employees.map((employee) => (employee.id === id ? { ...employee, ...values } : employee));
  const fail = (runError: string): Change => ({ next: { runError } });
  const saveAccount = (current: User, user: User, employee: Employee | undefined, log: string, actionName: string): Change => {
    const users = state.users.map((item) => item.userId === current.userId ? user : item);
    if (!canChangeSettings(users, state.roles)) return fail("At least one active user must be able to change settings");
    return {
      next: {
        users,
        user: users.find((item) => item.userId === state.user.userId) ?? state.user,
        employees: employee ? state.employees.map((item) => item.id === current.employeeId ? employee : item) : state.employees,
        runError: undefined,
      },
      log,
      action: actionName,
      entityId: current.userId,
    };
  };
  const validTime = (at?: string) => !at || Number.isFinite(Date.parse(at));
  switch (action.type) {
    case "switchUser": return { next: { user: userFor(action.employeeId, state.users, buildOrg(state.employees)) ?? state.user } };
    case "setAbsent": return { next: { absentToday: action.absent ? [...new Set([...state.absentToday, action.id])] : state.absentToday.filter((id) => id !== action.id) }, log: `Marked ${nameOf(action.id)} ${action.absent ? "absent" : "present"} today`, action: "manager_availability.updated", entityId: action.id };
    case "updateLine": {
      const item = state.approvals.find((approval) => approval.id === action.id);
      if (!item || item.body.kind !== "transfer" || !canUpdateLine(item, state, companyNow(state))) return { next: {} };
      const { employeeId, move, effective, reason } = item.body;
      const employee = state.employees.find((person) => person.id === employeeId)!;
      const now = effective <= TODAY;
      const base = now ? passOnReportees(state.employees, employeeId) : state.employees;
      return { next: {
        approvals: state.approvals.map((approval) => (approval === item ? { ...approval, status: "Approved", updatedBy: state.user.name } : approval)),
        letters: [{ ...transferLetter(employee, move, effective, reason, buildOrg(state.employees)), id: `L-${state.letters.length + 1}` }, ...state.letters],
        employees: base.map((person) => (person.id !== employeeId ? person : now ? completeMove(person, { ...move, from: effective, reason, changedBy: state.user.name }, SITE_LEADS[move.site].hrbp) : { ...person, nextMove: { ...move, from: effective, reason, changedBy: state.user.name } })), 
      }, log: `Updated the reporting line of ${employee.name}`, action: "reporting_line.updated", entityId: employeeId, affectsPay: now };
    }
    case "saveUsers":
      if (!may(state, "Change settings") || !canChangeSettings(action.users, state.roles)) return { next: {} };
      return { next: { users: action.users, user: action.users.find((user) => user.employeeId === state.user.employeeId) ?? state.user }, log: action.what, action: "users.updated" };
    case "saveRoles":
      if (!may(state, "Change settings") || !canChangeSettings(state.users, action.roles) || Object.values(action.roles).some((role) => breaksSeparation(role.permissions))) return { next: {} };
      return { next: { roles: action.roles }, log: action.what, action: "roles.updated" };
    case "saveSettings":
      if (!may(state, "Change settings")) return { next: {} };
      return { next: { settings: { ...state.settings, ...action.change } }, log: action.what, action: "settings.updated" };
    case "addEmployees": {
      if (!may(state, "Add and edit employees") || action.employees.some((employee) => !Number.isSafeInteger(totalSalary(employee.salary)) || totalSalary(employee.salary) <= 0)) return fail("Every employee needs a valid, finite salary");
      const known = new Set(state.employees.map((employee) => employee.id));
      const incoming = action.employees.filter((employee) => {
        if (known.has(employee.id)) return false;
        known.add(employee.id);
        return true;
      });
      if (!incoming.length) return { next: { runError: undefined } };
      const added: Employee[] = [];
      const accounts: User[] = [];
      for (const employee of incoming) {
        const duplicate = findAccountDuplicate(employee, [...state.employees, ...added], [...state.users, ...accounts]);
        if (duplicate) return fail(duplicateMessage(duplicate));
        added.push(recordSalary(recordWork(employee, "Joined", employee.startDate, "Initial appointment", state.user.name, state.employees.find((person) => person.id === employee.managerId)?.name), employee.salary, employee.startDate, "Initial appointment", state.user.name));
        accounts.push(createDefaultEmployeeUser(employee));
      }
      return {
        next: { employees: [...added, ...state.employees], users: [...accounts, ...state.users], inputConfirmed: false, runError: undefined },
        log: `Added ${added.length} employee(s) and ${accounts.length} linked account(s)`,
        action: "employee.created",
        affectsPay: true,
      };
    }
    case "resendInvitation": {
      if (!may(state, "Change settings")) return fail("Your role cannot manage accounts");
      const current = state.users.find((user) => user.userId === action.userId);
      const employee = state.employees.find((person) => person.id === current?.employeeId);
      if (!current || !employee) return fail("Account not found");
      if (current.status !== "Invited") return fail("Only an invited account can receive another invitation");
      if (!validTime(action.at)) return fail("Invitation timestamp is invalid");
      const invitation = accountInvitation(employee);
      if (!invitation.invitationChannel) return fail("Add a personal email or phone before resending the invitation");
      const contacts = employeeAccountContacts(employee);
      const prepared = {
        ...current,
        invitationChannel: invitation.invitationChannel,
        email: invitation.invitationChannel === "Email" && !current.workEmailVerifiedAt ? contacts.personalEmail : current.email,
      };
      const user = resendAccountInvitation(prepared, action.at ?? FAKE_INVITATION_SENT_AT);
      return saveAccount(current, user, undefined, `Simulated ${invitation.invitationChannel} invitation resend for ${current.name}`, "account.invitation_resent");
    }
    case "activateAccount": {
      if (!may(state, "Change settings")) return fail("Your role cannot manage accounts");
      const current = state.users.find((user) => user.userId === action.userId);
      if (!current) return fail("Account not found");
      if (current.status !== "Invited") return fail("Only an invited account can be activated");
      if (!validTime(action.at)) return fail("Activation timestamp is invalid");
      const at = action.at ?? FAKE_ACTIVATED_AT;
      if (isInvitationExpired(current, at)) return fail("This invitation has expired; resend it before activation");
      return saveAccount(current, activateInvitation(current, at), undefined, `Simulated account activation for ${current.name}`, "account.activated");
    }
    case "suspendAccount": {
      if (!may(state, "Change settings")) return fail("Your role cannot manage accounts");
      const current = state.users.find((user) => user.userId === action.userId);
      if (!current) return fail("Account not found");
      if (current.status === "Suspended") return fail("Account is already suspended");
      return saveAccount(current, { ...current, status: "Suspended" }, undefined, `Suspended access for ${current.name}`, "account.suspended");
    }
    case "restoreAccount": {
      if (!may(state, "Change settings")) return fail("Your role cannot manage accounts");
      const current = state.users.find((user) => user.userId === action.userId);
      if (!current) return fail("Account not found");
      if (current.status !== "Suspended") return fail("Only a suspended account can be restored");
      const status: User["status"] = current.activatedAt ? "Active" : current.invitationChannel ? "Invited" : "Pending contact details";
      return saveAccount(current, { ...current, status }, undefined, `Restored account for ${current.name} as ${status}`, "account.restored");
    }
    case "verifyAccountContact": {
      if (!may(state, "Change settings")) return fail("Your role cannot manage accounts");
      const current = state.users.find((user) => user.userId === action.userId);
      const employee = state.employees.find((person) => person.id === current?.employeeId);
      if (!current || !employee) return fail("Account or linked employee not found");
      if (!validTime(action.at)) return fail("Verification timestamp is invalid");
      try {
        const updated = verifyContact(current, employee, action.contact, action.at ?? FAKE_CONTACT_VERIFIED_AT);
        return saveAccount(current, updated.user, updated.employee, `Simulated ${action.contact} verification for ${current.name}`, "account.contact_verified");
      } catch (error) {
        return fail(error instanceof Error ? error.message : "Contact could not be verified");
      }
    }
    case "updateWorkEmail": {
      if (!may(state, "Change settings")) return fail("Your role cannot manage accounts");
      const current = state.users.find((user) => user.userId === action.userId);
      const employee = state.employees.find((person) => person.id === current?.employeeId);
      if (!current || !employee) return fail("Account or linked employee not found");
      if (!isValidEmail(action.email)) return fail("Enter a valid work email");
      const updated = assignWorkEmail(current, employee, action.email);
      const duplicate = findContactDuplicate(updated.employee, state.employees, state.users);
      if (duplicate) return fail(duplicateMessage(duplicate));
      return saveAccount(current, updated.user, updated.employee, `Assigned an unverified work email for ${current.name}`, "account.work_email_updated");
    }
    case "updateAccountContact": {
      if (!may(state, "Change settings")) return fail("Your role cannot manage accounts");
      const current = state.users.find((user) => user.userId === action.userId);
      const employee = state.employees.find((person) => person.id === current?.employeeId);
      if (!current || !employee) return fail("Account or linked employee not found");
      if (!validTime(action.at)) return fail("Invitation timestamp is invalid");
      if (action.contact === "personalEmail" ? !isValidEmail(action.value) : !isValidPhone(action.value)) return fail(`Enter a valid ${action.contact === "personalEmail" ? "personal email" : "phone number"}`);
      const updated = updatePersonalContact(current, employee, action.contact, action.value, action.at ?? FAKE_INVITATION_SENT_AT);
      const duplicate = findContactDuplicate(updated.employee, state.employees, state.users);
      if (duplicate) return fail(duplicateMessage(duplicate));
      return saveAccount(current, updated.user, updated.employee, `Updated ${action.contact} for ${current.name}; any invitation is simulated`, "account.contact_updated");
    }
    case "editEmployee": {
      if (!may(state, "Add and edit employees") && action.id !== state.user.employeeId) return { next: {} };
      const current = state.employees.find((employee) => employee.id === action.id);
      if (!current) return { next: {} };
      const bankChanged = action.change.bank !== undefined || action.change.account !== undefined;
      const values = bankChanged ? { ...action.change, bankVerifiedAt: undefined, bankVerifiedBy: undefined } : action.change;
      const nonPay = ["phone", "nextOfKin", "documents", "bank", "account", "bankVerifiedAt", "bankVerifiedBy", "payOnHold", "profile", "workHistory", "salaryHistory"];
      return { next: { employees: editOne(action.id, values), runError: undefined }, log: `${nameOf(action.id)}: ${action.what}`, action: "employee.updated", entityId: action.id, before: JSON.stringify(current), after: JSON.stringify(values), affectsPay: Object.keys(action.change).some((key) => !nonPay.includes(key)) };
    }
    case "completeExit": {
      const employee = state.employees.find((person) => person.id === action.id);
      if (!may(state, "Add and edit employees") || !employee?.nextExit) return { next: {} };
      return completeExit(state, employee, employee.nextExit.date, employee.nextExit.exit);
    }
    case "cancelExit": {
      const employee = state.employees.find((person) => person.id === action.id);
      if (!may(state, "Approve exits") || !employee?.nextExit) return { next: {} };
      return { next: { employees: editOne(action.id, { nextExit: undefined, handover: undefined }) }, log: `Cancelled the planned exit of ${employee.name}`, action: "employee.exit_cancelled", entityId: action.id };
    }
    case "rehire": {
      const employee = state.employees.find((person) => person.id === action.id);
      if (!may(state, "Add and edit employees") || !employee?.exitDate) return { next: {} };
      const episode = { startDate: employee.startDate, exitDate: employee.exitDate, reason: employee.exit?.reason ?? "Other" };
      const rehired = recordWork(employee, "Rehire", TODAY, "Rehired after a previous employment episode", state.user.name, state.employees.find((person) => person.id === employee.managerId)?.name);
      return { next: { employees: editOne(action.id, { status: "Active", startDate: TODAY, serviceDate: employee.serviceDate, employmentHistory: [...employee.employmentHistory, episode], exitDate: undefined, exit: undefined, nextExit: undefined, handover: undefined, payOnHold: false, previousSalary: undefined, nextPay: undefined, workHistory: rehired.workHistory }) }, log: `${nameOf(action.id)} rehired with service history retained`, action: "employee.rehired", entityId: action.id, affectsPay: true };
    }
    case "stillWorking": return { next: { possibleExits: state.possibleExits.filter((item) => item.employeeId !== action.id) }, log: `Kept ${nameOf(action.id)} active`, action: "employee.exit_check_cleared", entityId: action.id };
    case "loadInputs":
      if (state.pending || !may(state, "Upload payroll inputs") || ["Approved", "Locked"].includes(state.run.status) || !action.rows.length) return { next: {} };
      return { next: { pending: loadInputs(action.name, action.rows, state.employees, state.inputs), inputConfirmed: false, runError: undefined }, log: `Submitted ${action.name} (${action.rows.length} monthly rows)`, action: "payroll_inputs.uploaded" };
    case "fixInput": {
      if (!state.pending) return { next: {} };
      const rows = [...state.pending.good, ...state.pending.issues.filter((issue) => issue.row.line !== action.line).map((issue) => issue.row), action.row];
      const checked = loadInputs(state.pending.name, rows, state.employees, state.inputs);
      return { next: { pending: { ...checked, skipped: state.pending.skipped } }, log: `Corrected monthly input row ${action.line}`, action: "payroll_inputs.corrected" };
    }
    case "skipInput": {
      if (!state.pending) return { next: {} };
      return { next: { pending: { ...state.pending, issues: state.pending.issues.filter((issue) => issue.row.line !== action.line), skipped: state.pending.skipped + 1 } }, log: `Left monthly input row ${action.line} out`, action: "payroll_inputs.row_skipped" };
    }
    case "skipAllInputIssues":
      if (!state.pending) return { next: {} };
      return { next: { pending: { ...state.pending, issues: [], skipped: state.pending.skipped + state.pending.issues.length } }, log: "Left all invalid monthly input rows out", action: "payroll_inputs.issues_skipped" };
    case "discardInputs":
      if (!state.pending || !may(state, "Upload payroll inputs")) return { next: {} };
      return { next: { pending: null }, log: `Discarded ${state.pending.name}`, action: "payroll_inputs.discarded" };
    case "approveInputs": {
      if (!may(state, "Approve payroll inputs") || !state.pending || state.pending.issues.length || !state.pending.good.length || ["Approved", "Locked"].includes(state.run.status)) return { next: {} };
      // Existing duplicates were rejected at load. New matches (e.g. approved
      // shift cover) arrived while this batch was waiting for approval.
      const current = new Map(state.inputs.filter((row) => row.period === PERIOD.key).map((row) => [row.employeeId, row]));
      const incoming = state.pending.good.map((row) => {
        const adjustment = current.get(row.employeeId);
        return adjustment ? mergeInput([row], adjustment)[0] : row;
      });
      const checked = loadInputs(state.pending.name, incoming, state.employees);
      if (checked.issues.length) {
        const problems = new Map(checked.issues.map((issue) => [issue.row.line, issue]));
        const issues = state.pending.good.flatMap((row) => {
          const issue = problems.get(row.line);
          return issue ? [{ ...issue, row }] : [];
        });
        return { next: { pending: { ...state.pending, good: state.pending.good.filter((row) => !problems.has(row.line)), issues } } };
      }
      const ids = new Set(incoming.map((row) => row.employeeId));
      return { next: {
        inputs: [...state.inputs.filter((row) => row.period !== PERIOD.key || !ids.has(row.employeeId)), ...incoming], pending: null, inputConfirmed: true,
        inputBatches: [...state.inputBatches, { name: state.pending.name, period: PERIOD.key, rows: incoming.length, by: state.user.employeeId }],
      }, log: `Approved ${incoming.length} monthly payroll input rows`, action: "payroll_inputs.approved", affectsPay: true };
    }
    case "confirmInputs":
      if (!may(state, "Approve payroll inputs") || state.pending) return { next: {} };
      return { next: { inputConfirmed: true }, log: "Confirmed the monthly payroll inputs are complete", action: "payroll_inputs.confirmed" };
    case "addExtra": {
      if (!may(state, "Enter overtime and extras") || action.extra.period !== PERIOD.key) return { next: {} };
      const row = rowFromExtra(action.extra, state.inputs.length + 2);
      return { next: { inputs: mergeInput(state.inputs, row), inputConfirmed: false, runError: undefined }, log: `Added a monthly adjustment for ${nameOf(row.employeeId)}`, action: "payroll_inputs.adjustment_added", entityId: row.employeeId, affectsPay: true };
    }
    case "removeExtra": if (!may(state, "Enter overtime and extras")) return { next: {} }; return { next: { inputs: state.inputs.filter((row) => row.id !== action.id), inputConfirmed: false }, log: "Removed a monthly payroll adjustment", action: "payroll_inputs.adjustment_removed", affectsPay: true };
    case "ask": {
      const id = `A-${101 + state.approvals.length}`;
      const employeeId = action.body.kind === "leave" ? action.body.request.employeeId : action.body.kind === "payReview" ? undefined : action.body.employeeId;
      const about = action.body.kind === "payReview" ? `${action.body.raises.length} employees` : nameOf(employeeId!);
      const leaver = action.body.kind === "exit" ? state.employees.find((employee) => employee.id === employeeId) : undefined;
      if (action.body.kind === "exit") {
        const open = state.approvals.some((approval) => approval.status === "Waiting" && approval.body.kind === "exit" && approval.body.employeeId === employeeId);
        const allowed = leaver && leaver.id !== state.user.employeeId && (may(state, "Add and edit employees") || leaver.managerId === state.user.employeeId);
        const { exit, effective } = action.body;
        if (!leaver || !allowed || leaver.status === "Left" || leaver.nextExit || open || effective < leaver.startDate || [exit.noticePay, exit.accruedLeavePay, exit.terminationCompensation, exit.outstandingAdvance].some((amount) => !Number.isSafeInteger(amount) || amount < 0)) return { next: {} };
      }
      const has = (id: string, permission: Permission) => state.users.some((user) => user.employeeId === id && user.status === "Active" && state.roles[user.role]?.permissions.includes(permission));
      const steps = leaver ? exitSteps(leaver, state.user, has) : stepsFor(action.body, state.user, companyNow(state));
      const top = action.body.kind === "leave" && !state.employees.find((employee) => employee.id === employeeId)?.managerId;
      const done = top || steps.every((step) => step.by);
      const applied = done && leaver && action.body.kind === "exit" ? applyExit(state, leaver, action.body.effective, action.body.exit) : undefined;
      if (applied?.next.runError) return applied;
      return { affectsPay: applied?.affectsPay, next: { ...applied?.next, approvals: [{ id, body: action.body, createdBy: state.user.name, createdById: state.user.employeeId, status: !done ? "Waiting" : action.body.kind === "transfer" ? "To update" : "Approved", steps: top ? [] : steps }, ...state.approvals] }, log: `Asked for approval ${id}: ${KIND_NAMES[action.body.kind]} for ${about}`, action: "approval.requested", entityId: id };
    }
    case "decide": {
      const item = state.approvals.find((approval) => approval.id === action.id);
      const employee = state.employees.find((person) => person.id === (item && employeeOf(item)));
      const company = companyNow(state);
      if (!item || whyNot(item, state, company)) return { next: {} };
      const decided: Approval = action.yes ? approve(item, state.user, company) : { ...item, status: "Rejected", reason: action.reason, steps: item.steps.map((step) => (step === item.steps.find((candidate) => !candidate.by) ? { ...step, by: state.user.name } : step)) };
      const finished = decided.status === "Approved";
      const next: Partial<AppState> = { approvals: state.approvals.map((approval) => (approval === item ? decided : approval)) };
      let affectsPay = false;
      const send = (drafts: Omit<Letter, "id">[]) => { next.letters = [...drafts.map((draft, index) => ({ ...draft, id: `L-${state.letters.length + 1 + index}` })), ...state.letters]; };
      if (finished && item.body.kind === "pay") {
        const { employeeId, to, effective, reason } = item.body;
        next.employees = state.employees.map((person) => (person.id === employeeId ? withNewPay(person, to, effective, reason, state.user.name) : person));
        affectsPay = effective <= PERIOD.start;
        send([payLetter(employee!, item.body.from, to, effective, reason)]);
      } else if (finished && item.body.kind === "payReview") {
        const { effective } = item.body;
        const raises = new Map(item.body.raises.map((raise) => [raise.employeeId, raise.to]));
        send(state.employees.filter((person) => raises.has(person.id)).map((person) => payLetter(person, person.salary, raises.get(person.id)!, effective, "Yearly pay review")));
        next.employees = state.employees.map((person) => (raises.has(person.id) ? withNewPay(person, raises.get(person.id)!, effective, "Yearly pay review", state.user.name) : person));
      } else if (finished && item.body.kind === "exit") {
        const applied = applyExit(state, employee!, item.body.effective, item.body.exit);
        if (applied.next.runError) return applied;
        Object.assign(next, applied.next);
        affectsPay = Boolean(applied.affectsPay);
      } else if (finished && item.body.kind === "leave") {
        const { policy, from } = item.body.request;
        affectsPay = from <= PERIOD.end && (state.leavePolicies.find((candidate) => candidate.id === policy)?.pay ?? 1) < 1;
        if (affectsPay) next.inputConfirmed = false;
      }
      return { next, affectsPay, log: `${action.yes ? "Approved" : "Rejected"} ${item.id}: ${KIND_NAMES[item.body.kind]}${employee ? ` for ${employee.name}` : ""}`, action: action.yes ? "approval.approved" : "approval.rejected", entityId: item.id };
    }
    case "withdraw": {
      const item = state.approvals.find((approval) => approval.id === action.id);
      if (!item || !canWithdraw(item, state)) return { next: {} };
      const cancelled = item.status === "Approved";
      return { next: { approvals: state.approvals.map((approval) => (approval === item ? { ...approval, status: "Withdrawn" } : approval)) }, log: `${cancelled ? "Cancelled approved leave" : "Withdrew"} ${action.id} for ${nameOf(employeeOf(item) ?? "")}`, action: cancelled ? "leave.cancelled" : "approval.withdrawn", entityId: action.id };
    }
    case "issueLetter": if (!may(state, "Issue letters")) return { next: {} }; return { next: { letters: [{ ...action.letter, id: `L-${state.letters.length + 1}` }, ...state.letters] }, log: `Sent a letter to ${nameOf(action.letter.employeeId)}`, action: "letter.sent", entityId: action.letter.employeeId };
    case "openLetter": return state.opened[action.id] ? { next: {} } : { next: { opened: { ...state.opened, [action.id]: TODAY } }, log: `Opened letter ${action.id}`, action: "letter.opened", entityId: action.id };
    case "savePolicy":
      if (!may(state, "Change settings") || belowLaw(action.policy)) return { next: {} };
      return { next: { leavePolicies: state.leavePolicies.map((policy) => (policy.id === action.policy.id ? action.policy : policy)) }, log: `Changed ${action.policy.name} policy`, action: "leave_policy.updated", entityId: action.policy.id, affectsPay: true };
    case "saveReview":
      if (!may(state, "Run the yearly review")) return { next: {} };
      return { next: { reviews: state.reviews.map((review) => (review.employeeId === action.review.employeeId ? action.review : review)) }, log: `Saved the review for ${nameOf(action.review.employeeId)}`, action: "review.saved", entityId: action.review.employeeId };
    case "submitSelfAssessment": {
      const current = state.reviews.find((review) => review.employeeId === action.review.employeeId && review.cycleYear === action.review.cycleYear);
      if (!current || current.cycleYear !== state.cycle.year || state.cycle.closed || current.stage !== "Self-review" || action.review.stage !== "Self-review" || current.selfSubmittedAt || state.user.employeeId !== current.employeeId) return { next: {} };
      const candidate: Review = {
        ...current,
        objectives: action.review.objectives.map(({ id, goal, achievement, selfRating }) => ({ id, goal, achievement, selfRating })),
        competencies: action.review.competencies.map(({ competency, examples, selfRating }) => ({ competency, examples, selfRating })),
        nextYearGoals: action.review.nextYearGoals.map(({ id, title, description, intendedOutcome }) => ({ id, title, description, intendedOutcome })),
        overallSelfRating: action.review.overallSelfRating,
        selfComment: action.review.selfComment?.trim() || undefined,
      };
      if (validateSelfAssessment(candidate).length) return { next: {} };
      const submitted: Review = { ...candidate, stage: "Manager review", selfSubmittedAt: timestamp(), managerSubmittedAt: undefined, version: current.version + 1 };
      return {
        next: { reviews: state.reviews.map((review) => review === current ? submitted : review) },
        log: `Submitted the self-assessment for ${nameOf(current.employeeId)}`, action: "performance.self_submitted", entityId: current.employeeId,
        before: JSON.stringify(current), after: JSON.stringify(submitted),
      };
    }
    case "submitManagerAssessment": {
      const current = state.reviews.find((review) => review.employeeId === action.review.employeeId && review.cycleYear === action.review.cycleYear);
      const employee = state.employees.find((person) => person.id === current?.employeeId);
      if (!current || !employee || current.cycleYear !== state.cycle.year || state.cycle.closed || current.stage !== "Manager review" || action.review.stage !== "Manager review" || !current.selfSubmittedAt || employee.managerId !== state.user.employeeId) return { next: {} };
      const objectives = current.objectives.map((objective, index) => ({
        ...objective,
        managerRating: action.review.objectives[index]?.managerRating,
        managerComment: action.review.objectives[index]?.managerComment?.trim() || undefined,
      }));
      const competencies = current.competencies.map((competency) => {
        const response = action.review.competencies.find((item) => item.competency === competency.competency);
        return { ...competency, managerRating: response?.managerRating, managerComment: response?.managerComment?.trim() || undefined };
      });
      const candidate: Review = { ...current, objectives, competencies, overallManagerRating: action.review.overallManagerRating, managerComment: action.review.managerComment?.trim() };
      if (validateManagerAssessment(candidate).length) return { next: {} };
      const weights = current.goals.map((goal) => goal.weight);
      const goals = legacyGoalsFromObjectives(objectives, weights);
      const rating = legacyRatingFromObjectives(objectives, weights);
      if (!rating) return { next: {} };
      const submitted: Review = { ...candidate, stage: "Done", goals, rating, managerSubmittedAt: timestamp(), version: current.version + 1 };
      return {
        next: { reviews: state.reviews.map((review) => review === current ? submitted : review) },
        log: `Completed the manager assessment for ${nameOf(current.employeeId)} with weighted rating ${rating}`, action: "performance.manager_submitted", entityId: current.employeeId,
        before: JSON.stringify(current), after: JSON.stringify(submitted),
      };
    }
    case "saveCycle": if (!may(state, "Run the yearly review")) return { next: {} }; return { next: { cycle: { ...state.cycle, selfReviewBy: action.selfReviewBy, managerBy: action.managerBy } }, log: "Changed yearly review dates", action: "review_cycle.updated" };
    case "closeCycle": if (!may(state, "Run the yearly review")) return { next: {} }; return { next: { cycle: { ...state.cycle, closed: true } }, log: `Closed ${state.cycle.year} reviews`, action: "review_cycle.closed" };
    case "setShift": if (!may(state, "Set shifts")) return { next: {} }; return { next: { rotation: { ...state.rotation, [action.team]: state.rotation[action.team].map((shift, index) => (index === action.week ? action.shift : shift)) } }, log: `Changed ${action.team} shift rotation`, action: "shift.updated", entityId: action.team };
    case "calculate": {
      if (!may(state, "Prepare payroll")) return fail("Your role cannot prepare payroll");
      if (!state.inputConfirmed || state.pending) return fail("Review and confirm the monthly payroll inputs first");
      try {
        const employees = state.employees.map(activateFuture);
        const leave = Object.fromEntries(Object.entries(unpaidLeaveDays(state.approvals, state.leavePolicies, PERIOD, state.settings.holidays.map((holiday) => holiday.date))).map(([id, days]) => [id, { unpaid: days, halfPay: 0 }]));
        const run = createRun(employees, state.inputs, PERIOD, state.user.employeeId, timestamp(), state.openingYtd, state.run.version, state.run.supersedesId, leave);
        return { next: { employees, run, runError: undefined }, log: `Calculated ${PERIOD.label} payroll version ${run.version}`, action: "payroll.calculated", entityId: run.id };
      } catch (error) { return fail(error instanceof Error ? error.message : "Payroll could not be calculated"); }
    }
    case "giveReason":
      if (!action.reason.trim()) return fail("Enter a reason");
      return { next: { run: { ...state.run, reasons: { ...state.run.reasons, [action.check]: action.reason.trim() } }, runError: undefined }, log: `Recorded the payroll exception reason for ${action.check}: ${action.reason.trim()}`, action: "payroll.exception_reason_recorded", entityId: state.run.id };
    case "submitRun": {
      if (!may(state, "Prepare payroll") || state.run.status !== "Calculated" || !state.run.lines.length) return fail("Calculate a current payroll before submission");
      const missing = payrollChecks(state.run.lines).find((check) => check.mustDecide && !state.run.reasons[check.id]?.trim());
      if (missing) return fail(`Record a reviewed reason for: ${missing.title}`);
      return { next: { run: { ...state.run, status: "Waiting for Finance", preparedBy: state.user.employeeId, sentBack: undefined }, runError: undefined }, log: `Submitted ${state.run.id} to Finance`, action: "payroll.submitted", entityId: state.run.id };
    }
    case "approveFinance":
      if (!may(state, "Approve payroll as finance") || state.run.status !== "Waiting for Finance" || state.run.preparedBy === state.user.employeeId) return fail("Finance cannot approve this run in its current state");
      return { next: { run: { ...state.run, status: "Waiting for CEO", financeApprovedBy: state.user.employeeId }, runError: undefined }, log: `Finance approved ${state.run.id}`, action: "payroll.finance_approved", entityId: state.run.id };
    case "approveCeo":
      if (!may(state, "Approve payroll as CEO") || state.run.status !== "Waiting for CEO" || !state.run.financeApprovedBy || state.run.preparedBy === state.user.employeeId) return fail("CEO approval requires prior Finance approval");
      return { next: { run: { ...state.run, status: "Approved", ceoApprovedBy: state.user.employeeId }, runError: undefined }, log: `CEO approved ${state.run.id}`, action: "payroll.ceo_approved", entityId: state.run.id };
    case "sendBack":
      if (!action.reason.trim() || !["Waiting for Finance", "Waiting for CEO"].includes(state.run.status)) return fail("A reason is required when sending payroll back");
      return { next: { run: { ...state.run, status: "Calculated", financeApprovedBy: undefined, ceoApprovedBy: undefined, sentBack: action.reason.trim() }, runError: undefined }, log: `Sent ${state.run.id} back: ${action.reason.trim()}`, action: "payroll.sent_back", entityId: state.run.id };
    case "lockRun":
      if (!may(state, "Prepare payroll") || state.run.status !== "Approved" || !state.run.ceoApprovedBy) return fail("Only CEO-approved payroll can be locked");
      return { next: { run: { ...state.run, status: "Locked" }, runError: undefined }, log: `Locked ${state.run.id}`, action: "payroll.locked", entityId: state.run.id };
    case "createCorrection": {
      if (!may(state, "Prepare payroll") || state.run.status !== "Locked") return fail("Only a locked run can have a correction");
      if (state.run.paymentBatches.some((batch) => ["Exported", "Sent"].includes(batch.status))) return fail("Cancel the unprocessed payment batch before correcting payroll");
      if (!action.supplementary && state.run.paymentBatches.some((batch) => batch.status === "Paid")) return fail("A paid run needs a supplementary payment, not a replacement");
      const history = state.runHistory.some((run) => run.id === state.run.id) ? state.runHistory : [...state.runHistory, state.run];
      return { next: { run: draftRun(state.run.version + 1, action.supplementary ? undefined : state.run.id), runHistory: history, inputConfirmed: false, runError: undefined }, log: `Started a ${action.supplementary ? "supplementary" : "correcting"} payroll after ${state.run.id}`, action: "payroll.correction_started", entityId: state.run.id };
    }
    case "recordPaymentBatch": {
      if (!may(state, "Download payment files") || state.run.status !== "Locked") return fail("Lock payroll before exporting payment instructions");
      if (state.run.paymentBatches.some((batch) => ["Exported", "Sent", "Paid"].includes(batch.status))) return fail("Cancel or reconcile the existing payment batch first");
      const batch = newPaymentBatch(state.run, state.employees, state.user.employeeId, timestamp());
      return { next: { run: { ...state.run, paymentBatches: [...state.run.paymentBatches, batch] }, runError: undefined }, log: `Created payment batch ${batch.id} with ${batch.rows} people`, action: "payment_batch.exported", entityId: batch.id, after: JSON.stringify(batch) };
    }
    case "setPaymentStatus": {
      const batch = state.run.paymentBatches.find((item) => item.id === action.id);
      const allowed = batch && ((batch.status === "Exported" && ["Cancelled", "Sent"].includes(action.status)) || (batch.status === "Sent" && ["Paid", "Failed"].includes(action.status)) || (batch.status === "Failed" && action.status === "Cancelled"));
      if (!may(state, "Download payment files") || !batch || !allowed) return fail("That payment-batch transition is not allowed");
      return { next: { run: { ...state.run, paymentBatches: state.run.paymentBatches.map((item) => (item.id === action.id ? { ...item, status: action.status, updatedAt: timestamp() } : item)) }, runError: undefined }, log: `Payment batch ${action.id} changed from ${batch.status} to ${action.status}`, action: "payment_batch.status_changed", entityId: action.id, before: batch.status, after: action.status };
    }
    case "releasePay": {
      const leaver = state.employees.find((employee) => employee.id === action.id);
      if (!may(state, "Release final pay")) return fail("Only Finance can release final pay");
      if (!leaver || openHandover(leaver).length) return fail("Finish the required exit checklist before releasing pay");
      if (state.run.paymentBatches.some((batch) => batch.status === "Sent")) return fail("A sent payment batch must be reconciled before releasing pay");
      return { next: {
        employees: editOne(action.id, { payOnHold: false }),
        run: { ...state.run, paymentBatches: state.run.paymentBatches.map((batch) => (batch.status === "Exported" ? { ...batch, status: "Cancelled", updatedAt: timestamp() } : batch)) },
      }, log: `Released final pay for ${nameOf(action.id)}; obsolete exports were cancelled`, action: "payment_hold.released", entityId: action.id };
    }
    case "verifyBank": {
      if (!may(state, "Add and edit employees")) return { next: {} };
      return { next: {
        employees: editOne(action.id, { bankVerifiedAt: TODAY, bankVerifiedBy: state.user.employeeId }),
        run: { ...state.run, paymentBatches: state.run.paymentBatches.map((batch) => (batch.status === "Exported" ? { ...batch, status: "Cancelled", updatedAt: timestamp() } : batch)) },
      }, log: `Verified bank details for ${nameOf(action.id)}; obsolete exports were cancelled`, action: "bank_details.verified", entityId: action.id };
    }
    case "markRemitted":
      if (!may(state, "Download payment files") || state.run.status !== "Locked") return fail("Only locked-run remittances can be updated");
      return { next: { run: { ...state.run, remittances: { ...state.run.remittances, [action.kind]: "Remitted" } } }, log: `Marked ${action.kind} remitted for ${state.run.id}`, action: "statutory.remitted", entityId: state.run.id };
    default: return changeMore(state, action);
  }
}

export function reducer(state: AppState, action: Action): AppState {
  const result = change(state, action);
  const next = { ...state, ...result.next };
  if (result.affectsPay && ["Calculated", "Waiting for Finance", "Waiting for CEO", "Approved"].includes(state.run.status)) {
    const history = state.run.status === "Approved" ? [...state.runHistory, { ...state.run, status: "Superseded" as const }] : state.runHistory;
    next.run = draftRun(state.run.version, state.run.supersedesId);
    next.runHistory = history;
  }
  if (result.log) {
    const at = timestamp();
    next.audit = [{ id: `audit-${state.audit.length + 1}`, at, actorId: state.user.employeeId, action: result.action ?? action.type, entityId: result.entityId, before: result.before, after: result.after, when: at, who: state.user.name, what: result.log }, ...state.audit];
  }
  return next;
}

interface Store { state: AppState; dispatch: Dispatch<Action>; employeeById: Map<string, Employee>; org: Org; company: Company }
const Context = createContext<Store | null>(null);

export function StoreProvider({ startAs, children }: { startAs?: string; children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, undefined, () => { const initial = initialState(); return startAs ? { ...initial, user: userFor(startAs, initial.users, buildOrg(initial.employees))! } : initial; });
  const employeeById = useMemo(() => new Map(state.employees.map((employee) => [employee.id, employee])), [state.employees]);
  const org = useMemo(() => buildOrg(state.employees), [state.employees]);
  const company = useMemo(() => companyNow(state), [state]);
  const value = useMemo(() => ({ state, dispatch, employeeById, org, company }), [state, employeeById, org, company]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useStore(): Store {
  const store = useContext(Context);
  if (!store) throw new Error("useStore must be used inside StoreProvider");
  return store;
}
