import { TODAY, workingDays } from "../data/dates";
import type { Employee, ExitRecord, LeaveRequest, Move, Salary } from "../data/types";
import { HOLIDAYS, type LeavePolicy, type LeaveUse } from "../leave/policy";
import type { Money } from "../payroll/money";
import { may, type Permission, type RoleTable, type User } from "./permissions";

/** Every module that needs a yes uses this one list, so there is one inbox and one set of rules. */
export type ApprovalBody =
  | { kind: "leave"; request: LeaveRequest }
  | { kind: "pay"; employeeId: string; from: Salary; to: Salary; effective: string; reason: string }
  | { kind: "transfer"; employeeId: string; move: Move; effective: string; reason: string }
  /** `effective` is the last working day. */
  | { kind: "exit"; employeeId: string; effective: string; reason: string; exit: ExitRecord }
  | { kind: "payReview"; raises: { employeeId: string; to: Salary }[]; monthlyCost: Money; effective: string };
export type ApprovalKind = ApprovalBody["kind"];

/**
 * Who a step belongs to. The two manager steps are found in the org tree each time,
 * so a request follows the employee if their reporting line changes.
 */
export type StepRole = "Line manager" | "New line manager" | "HR manager" | "Finance head" | "CEO";
export interface Step { role: StepRole; by?: string }
export interface Approval {
  id: string;
  body: ApprovalBody;
  steps: Step[];
  /** "To update" is a transfer everyone approved, waiting for the HR business partner to change the reporting line. */
  status: "Waiting" | "To update" | "Approved" | "Rejected" | "Withdrawn";
  createdBy: string;
  createdById?: string;
  reason?: string;
  updatedBy?: string;
}

export const KIND_NAMES: Record<ApprovalKind, string> = { leave: "Leave", transfer: "Transfer", pay: "Pay change", exit: "Exit", payReview: "Yearly pay review" };
const STEPS: Record<ApprovalKind, StepRole[]> = { leave: ["Line manager"], transfer: ["Line manager", "New line manager"], pay: ["Finance head", "CEO"], exit: ["Line manager", "HR manager"], payReview: ["Finance head", "CEO"] };

/** What the rules need to know about the company right now. */
export interface Company { get(id?: string): Employee | undefined; isAway(id: string): boolean }

export const currentStep = (a: Approval) => a.steps.find((s) => !s.by);
export const employeeOf = (a: Approval) => (a.body.kind === "leave" ? a.body.request.employeeId : a.body.kind === "payReview" ? undefined : a.body.employeeId);

/** Away means on approved leave today, or marked absent. */
export function awayToday(approvals: Approval[], absent: string[], today: string): Set<string> {
  const onLeave = approvals.flatMap((a) => (a.body.kind === "leave" && a.status === "Approved" && !a.body.request.half && a.body.request.from <= today && a.body.request.to >= today ? [a.body.request.employeeId] : []));
  return new Set([...onLeave, ...absent]);
}

export interface Approver { person: Employee; standsInFor?: Employee }

/** Starts at the manager and goes up the tree only while the person is away. */
export function managerOrNextUp(managerId: string | undefined, c: Company): Approver | null {
  const first = c.get(managerId);
  for (let e = first, hops = 0; e && hops < 20; e = c.get(e.managerId), hops++) {
    if (e.status === "Active" && !c.isAway(e.id)) return { person: e, standsInFor: e === first ? undefined : first };
  }
  return null;
}

export function approverOf(a: Approval, step: Step, c: Company): Approver | null {
  if (step.role === "Line manager") return managerOrNextUp(c.get(employeeOf(a))?.managerId, c);
  if (step.role === "New line manager" && a.body.kind === "transfer") return managerOrNextUp(a.body.move.managerId, c);
  return null;
}

/**
 * An exit needs two different people. The proposer's own step is already agreed. The CEO replaces
 * the HR manager when HR is leaving or is also the line manager.
 */
export function exitSteps(employee: Employee, creator: User, has: (id: string, permission: Permission) => boolean): Step[] {
  const { managerId } = employee;
  const line: Step[] = managerId ? [{ role: "Line manager", by: managerId === creator.employeeId ? creator.name : undefined }] : [];
  if (has(employee.id, "Approve exits") || (managerId && has(managerId, "Approve exits"))) return managerId && has(managerId, "Approve pay as CEO") ? line : [...line, { role: "CEO" }];
  return [...line, { role: "HR manager", by: has(creator.employeeId, "Approve exits") ? creator.name : undefined }];
}

/** Builds the steps for a new request. A manager who proposes a transfer has already agreed to it. */
export function stepsFor(body: ApprovalBody, creator: User, c: Company): Step[] {
  const steps = STEPS[body.kind].map((role): Step => ({ role }));
  if (body.kind !== "transfer") return steps;
  const from = c.get(body.employeeId)?.managerId, to = body.move.managerId;
  const needed = from === to ? steps.slice(0, 1) : steps;
  return needed.map((s) => (creator.employeeId === (s.role === "Line manager" ? from : to) ? { ...s, by: creator.name } : s));
}

const pay = { "HR manager": "Approve exits", "Finance head": "Approve pay as finance", CEO: "Approve pay as CEO" } as const;
const createdBy = (a: Approval, user: User) => (a.createdById ? a.createdById === user.employeeId : a.createdBy === user.name);
type Person = { user: User; roles: RoleTable };

/** Returns why this person can't decide, or null if they can. HR has no way in: leave belongs to the managers. */
export function whyNot(a: Approval, who: Person, c: Company): string | null {
  const step = currentStep(a);
  if (a.status !== "Waiting" || !step) return "Already decided";
  if (employeeOf(a) === who.user.employeeId) return "You can't approve your own request";
  if (step.role === "Line manager" || step.role === "New line manager") {
    const approver = approverOf(a, step, c);
    if (!approver) return "Nobody above this employee is available";
    if (approver.person.id === who.user.employeeId) return null;
    return `Waiting for ${approver.person.name}${approver.standsInFor ? `, because ${approver.standsInFor.name} is away` : ""}`;
  }
  if (createdBy(a, who.user)) return "You can't approve what you proposed";
  return may(who, pay[step.role]) ? null : `Waiting for the ${step.role === "Finance head" ? "finance head" : step.role}`;
}

/** The HR business partner makes the change once every manager has agreed. The HR manager covers if they are away. */
export function canUpdateLine(a: Approval, who: Person, c: Company): boolean {
  if (a.status !== "To update" || !may(who, "Update reporting lines")) return false;
  const hrbpId = c.get(employeeOf(a))?.hrbpId;
  return who.user.employeeId === hrbpId || ((!hrbpId || c.isAway(hrbpId)) && who.user.role === "HR manager");
}

/** A waiting request can be withdrawn. Approved leave can be cancelled only before it starts, so payroll and past records never change. */
export function canWithdraw(a: Approval, who: Person): boolean {
  const own = a.body.kind === "leave" && employeeOf(a) === who.user.employeeId;
  if (a.status === "Waiting") return own || createdBy(a, who.user);
  return a.status === "Approved" && a.body.kind === "leave" && a.body.request.from > TODAY && (own || may(who, "Request leave for an employee"));
}

/** Marks the current step, and the next one too when the same person covers both managers. */
export function approve(a: Approval, user: User, c: Company): Approval {
  let steps = a.steps;
  do {
    const at = steps.findIndex((s) => !s.by);
    steps = steps.map((s, i) => (i === at ? { ...s, by: user.name } : s));
  } while (steps.some((s) => !s.by) && approverOf(a, steps.find((s) => !s.by)!, c)?.person.id === user.employeeId);
  const finished = steps.every((s) => s.by);
  return { ...a, steps, status: !finished ? "Waiting" : a.body.kind === "transfer" ? "To update" : "Approved" };
}

export function leaveUses(approvals: Approval[], taken: Record<string, LeaveUse[]>, employeeId: string): LeaveUse[] {
  const asked = approvals.flatMap((a) => (a.body.kind === "leave" && a.body.request.employeeId === employeeId && (a.status === "Waiting" || a.status === "Approved") ? [{ policy: a.body.request.policy, from: a.body.request.from, to: a.body.request.to, days: a.body.request.days, waiting: a.status === "Waiting" }] : []));
  return [...(taken[employeeId] ?? []), ...asked];
}

/** Turns approved half-pay and unpaid leave into days that payroll must not pay. */
export function unpaidLeaveDays(approvals: Approval[], policies: LeavePolicy[], period: { start: string; end: string }, holidays: readonly string[] = HOLIDAYS): Record<string, number> {
  const out: Record<string, number> = {};
  for (const a of approvals) {
    if (a.body.kind !== "leave" || a.status !== "Approved") continue;
    const { employeeId, policy, from, to, half } = a.body.request;
    const pay = policies.find((p) => p.id === policy)?.pay ?? 1;
    if (pay === 1 || to < period.start || from > period.end) continue;
    const days = workingDays(from > period.start ? from : period.start, to < period.end ? to : period.end).filter((d) => !holidays.includes(d)).length;
    out[employeeId] = (out[employeeId] ?? 0) + days * (half ? 0.5 : 1) * (1 - pay);
  }
  return out;
}
