/** Shifts, goals, calibration, sign-off, letter responses and exit checklists. Every rule is enforced here, not only in the screens. */
import { HANDOVER, type HandoverItem } from "../core/final-pay";
import { buildOrg } from "../core/people";
import { PERIOD, TODAY, addDays } from "../data/dates";
import { SITE_LEADS } from "../data/seed";
import type { Employee, Extra } from "../data/types";
import type { Rating } from "../performance/assessment";
import { goalProblems, type GoalPlan, type PlannedGoal } from "../performance/goals";
import { rowFromExtra, type PayrollInputRow } from "../payroll/inputs";
import { checkAssignment, describe, hoursOf, indexShifts, missedInARow, overtimePay, swapProblem, weekStart, type Shift, type ShiftContext, type ShiftDraft, type ShiftPerson, type ShiftRules, type ShiftType, type Swap } from "../shifts/shifts";
import { may, seesOf } from "./permissions";
import type { AppState, Change } from "./store";

export type MoreAction =
  | { type: "saveShiftType"; shiftType: ShiftType }
  | { type: "deleteShiftType"; id: string }
  | { type: "saveShiftRules"; rules: ShiftRules }
  | { type: "saveShift"; shift: ShiftDraft; repeat?: number; copyPeopleFrom?: string }
  | { type: "deleteShift"; id: string }
  | { type: "copyWeek"; from: string; site: string; department: string }
  | { type: "assignShift"; id: string; employeeId: string }
  | { type: "unassignShift"; id: string; employeeId: string }
  | { type: "shiftAbsence"; id: string; employeeId: string; absent: boolean; reason?: string }
  | { type: "coverShift"; id: string; employeeId: string; replacementId: string }
  | { type: "decideOvertime"; id: string; employeeId: string; yes: boolean; hours: number }
  | { type: "askSwap"; swap: Pick<Swap, "shiftId" | "employeeId" | "withShiftId" | "withEmployeeId" | "reason"> }
  | { type: "answerSwap"; id: string; yes: boolean }
  | { type: "decideSwap"; id: string; yes: boolean }
  | { type: "withdrawSwap"; id: string }
  | { type: "saveGoals"; employeeId: string; goals: PlannedGoal[]; submit: boolean }
  | { type: "decideGoals"; employeeId: string; yes: boolean; note?: string }
  | { type: "calibrate"; employeeId: string; rating: Rating; reason: string }
  | { type: "signReview"; employeeId: string; agree: boolean; comment: string }
  | { type: "respondLetter"; id: string; text: string }
  | { type: "handover"; id: string; item: HandoverItem; done: boolean };

const NOTHING: Change = { next: {} };

/** Everyone with full view manages every shift, a plant manager their site, and other managers their own department there. */
export function canManageShift(state: AppState, shift: Pick<Shift, "site" | "department">): boolean {
  if (!may(state, "Set shifts")) return false;
  if (seesOf(state) === "Everyone") return true;
  const me = state.employees.find((e) => e.id === state.user.employeeId);
  return Boolean(me && me.site === shift.site && (SITE_LEADS[shift.site]?.plant === me.id || me.department === shift.department));
}

/** Match the schedule's employee picker when applying individual and CSV assignments. */
function canAssignEmployee(state: AppState, employee: Employee) {
  const manager = state.user.employeeId;
  switch (seesOf(state)) {
    case "Everyone": return true;
    case "Employees assigned to them": return employee.hrbpId === manager;
    case "Everyone below them": {
      const below = buildOrg(state.employees).below(manager);
      return below.has(employee.id) || (employee.status === "Left" && !!employee.managerId && (employee.managerId === manager || below.has(employee.managerId)));
    }
    default: return false;
  }
}
export const shiftContext = (state: Pick<AppState, "shifts" | "approvals" | "absentToday" | "shiftRules">): ShiftContext => ({ index: indexShifts(state.shifts), approvals: state.approvals, absentToday: state.absentToday, rules: state.shiftRules });

/** One row per person and month, so a new amount is added to what is already there. */
export function mergeInput(inputs: PayrollInputRow[], row: PayrollInputRow): PayrollInputRow[] {
  const old = inputs.find((item) => item.employeeId === row.employeeId && item.period === row.period);
  if (!old) return [...inputs, row];
  const merged = { ...old, note: [old.note, row.note].filter(Boolean).join("; ") };
  for (const key of ["unpaidDays", "halfPayDays", "overtimeOnPayroll", "overtimeInCash", "bonus", "advanceRepayment", "noticePay", "accruedLeavePay", "terminationCompensation"] as const) merged[key] = old[key] + row[key];
  return [...inputs.filter((item) => item !== old), merged];
}

const nextNumber = (ids: string[]) => Math.max(0, ...ids.map((id) => Number(id.split("-").at(-1)) || 0)) + 1;
const validTime = (time: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(time);
const validHours = (s: { start: string; end: string; breakMinutes: number }) => validTime(s.start) && validTime(s.end) && s.start !== s.end && s.breakMinutes >= 0 && hoursOf({ date: TODAY, ...s }) > 0;

export function changeMore(state: AppState, action: MoreAction): Change {
  const person = (id?: string): Employee | undefined => state.employees.find((e) => e.id === id);
  const nameOf = (id: string) => person(id)?.name ?? id;
  const editShift = (id: string, people: (people: ShiftPerson[]) => ShiftPerson[]) => state.shifts.map((s) => (s.id === id ? { ...s, people: people(s.people) } : s));
  const managed = (id: string) => { const shift = state.shifts.find((s) => s.id === id); return shift && canManageShift(state, shift) ? shift : undefined; };
  const closeSwaps = (affected: (swap: Swap) => boolean) => state.swaps.map((swap) => (swap.status.startsWith("Waiting") && affected(swap) ? { ...swap, status: "Withdrawn" as const } : swap));

  switch (action.type) {
    case "saveShiftType": {
      const type = { ...action.shiftType, name: action.shiftType.name.trim() };
      if (!may(state, "Set shifts") || seesOf(state) !== "Everyone" || !type.name || !validHours(type)) return NOTHING;
      if (state.shiftTypes.some((t) => t.id !== type.id && t.name.toLowerCase() === type.name.toLowerCase())) return NOTHING;
      const known = state.shiftTypes.some((t) => t.id === type.id);
      return { next: { shiftTypes: known ? state.shiftTypes.map((t) => (t.id === type.id ? type : t)) : [...state.shiftTypes, { ...type, id: `type-${nextNumber(state.shiftTypes.map((t) => t.id))}` }] }, log: `${known ? "Changed" : "Added"} the ${type.name} shift type`, action: "shift_type.saved" };
    }
    case "deleteShiftType": {
      const type = state.shiftTypes.find((t) => t.id === action.id);
      if (!type || !may(state, "Set shifts") || seesOf(state) !== "Everyone") return NOTHING;
      return { next: { shiftTypes: state.shiftTypes.filter((t) => t !== type) }, log: `Deleted the ${type.name} shift type`, action: "shift_type.deleted" };
    }
    case "saveShiftRules": {
      const r = action.rules;
      if (!may(state, "Set shifts") || seesOf(state) !== "Everyone" || !(r.minRestHours >= 0 && r.minRestHours <= 24 && r.maxWeeklyHours > 0 && r.maxWeeklyHours <= 100 && r.overtimeFactor >= 1 && r.overtimeFactor <= 4)) return NOTHING;
      return { next: { shiftRules: r }, log: "Changed the shift rules", action: "shift_rules.updated" };
    }
    case "saveShift": {
      const draft = { ...action.shift, name: action.shift.name.trim(), notes: action.shift.notes.trim() };
      if (!canManageShift(state, draft) || !draft.name || !validHours(draft) || !Number.isInteger(draft.needed) || draft.needed < 1 || draft.needed > 500) return NOTHING;
      if (draft.id) {
        const old = managed(draft.id);
        if (!old) return NOTHING;
        const c = shiftContext(state);
        if (old.people.some((p) => p.status === "Planned" && checkAssignment(c, draft, person(p.employeeId)!).stops.length)) return NOTHING;
        if ((old.date !== draft.date || old.start !== draft.start || old.end !== draft.end) && old.people.some((p) => p.overtime?.status === "Approved")) return NOTHING;
        const people = old.people.map((p) => (p.overtime?.status === "Proposed" ? { ...p, overtime: { ...p.overtime, hours: hoursOf(draft), amount: overtimePay(person(p.employeeId)!, hoursOf(draft), state.shiftRules) } } : p));
        return { next: { shifts: state.shifts.map((s) => (s === old ? { ...draft, people } : s)) }, log: `Changed shift ${describe({ ...draft, people: [] })}`, action: "shift.updated", entityId: draft.id };
      }
      let number = nextNumber(state.shifts.map((s) => s.id));
      const copied = action.copyPeopleFrom ? managed(action.copyPeopleFrom)?.people.filter((p) => !p.coverFor).map((p) => p.employeeId) ?? [] : [];
      let shifts = state.shifts;
      const days = Math.min(31, Math.max(1, action.repeat ?? 1));
      for (let day = 0; day < days; day++) {
        const next: Shift = { ...draft, id: `S-${number++}`, date: addDays(draft.date, day), people: [] };
        const c = shiftContext({ ...state, shifts });
        next.people = copied.filter((id) => !checkAssignment(c, next, person(id)!).stops.length).map((employeeId) => ({ employeeId, status: "Planned" }));
        shifts = [...shifts, next];
      }
      return { next: { shifts }, log: `Created ${days === 1 ? "shift" : `${days} shifts from`} ${describe({ ...draft, people: [] })}`, action: "shift.created" };
    }
    case "deleteShift": {
      const shift = managed(action.id);
      if (!shift || shift.people.some((p) => p.overtime?.status === "Approved")) return NOTHING;
      return { next: { shifts: state.shifts.filter((s) => s !== shift), swaps: closeSwaps((swap) => swap.shiftId === shift.id || swap.withShiftId === shift.id) }, log: `Deleted shift ${describe(shift)}`, action: "shift.deleted", entityId: shift.id };
    }
    case "copyWeek": {
      const to = addDays(action.from, 7);
      const chosen = state.shifts.filter((s) => weekStart(s.date) === action.from && (!action.site || s.site === action.site) && (!action.department || s.department === action.department) && canManageShift(state, s));
      let number = nextNumber(state.shifts.map((s) => s.id)), shifts = state.shifts, made = 0;
      for (const shift of chosen) {
        const date = addDays(shift.date, 7);
        if (shifts.some((s) => s.date === date && s.name === shift.name && s.start === shift.start && s.site === shift.site && s.department === shift.department)) continue;
        const next: Shift = { ...shift, id: `S-${number++}`, date, people: [] };
        const c = shiftContext({ ...state, shifts });
        next.people = shift.people.filter((p) => !p.coverFor && !checkAssignment(c, next, person(p.employeeId)!).stops.length).map((p) => ({ employeeId: p.employeeId, status: "Planned" }));
        shifts = [...shifts, next]; made++;
      }
      return made ? { next: { shifts }, log: `Copied ${made} shifts to the week of ${to}`, action: "shift.week_copied" } : NOTHING;
    }
    case "assignShift": {
      const shift = managed(action.id), e = person(action.employeeId);
      if (!shift || !e || !canAssignEmployee(state, e) || shift.people.some((p) => p.employeeId === e.id) || checkAssignment(shiftContext(state), shift, e).stops.length) return NOTHING;
      return { next: { shifts: editShift(shift.id, (people) => [...people, { employeeId: e.id, status: "Planned" }]) }, log: `Added ${e.name} to ${describe(shift)}`, action: "shift.assigned", entityId: e.id };
    }
    case "unassignShift": {
      const shift = managed(action.id), gone = shift?.people.find((p) => p.employeeId === action.employeeId);
      if (!shift || !gone || gone.overtime?.status === "Approved" || gone.coveredBy) return NOTHING;
      return {
        next: {
          shifts: editShift(shift.id, (people) => people.filter((p) => p !== gone).map((p) => (p.coveredBy === gone.employeeId ? { ...p, coveredBy: undefined } : p))),
          swaps: closeSwaps((swap) => (swap.shiftId === shift.id && swap.employeeId === gone.employeeId) || (swap.withShiftId === shift.id && swap.withEmployeeId === gone.employeeId)),
        }, log: `Removed ${nameOf(gone.employeeId)} from ${describe(shift)}`, action: "shift.unassigned", entityId: gone.employeeId,
      };
    }
    case "shiftAbsence": {
      const shift = managed(action.id), who = shift?.people.find((p) => p.employeeId === action.employeeId);
      if (!shift || !who || (who.status === "Absent") === action.absent || who.coveredBy || who.coverFor || (action.absent && !action.reason)) return NOTHING;
      if (!action.absent && checkAssignment({ ...shiftContext(state), absentToday: [] }, shift, person(who.employeeId)!).stops.length) return NOTHING;
      const shifts = editShift(shift.id, (people) => people.map((p) => (p === who ? { ...p, status: action.absent ? "Absent" : "Planned", reason: action.absent ? action.reason : undefined } : p)));
      const missed = missedInARow(shifts, who.employeeId);
      const others = state.possibleExits.filter((item) => item.employeeId !== who.employeeId);
      const today = shift.date === TODAY;
      return {
        next: {
          shifts,
          possibleExits: missed && person(who.employeeId)?.status === "Active" ? [...others, { employeeId: who.employeeId, ...missed }] : others,
          absentToday: !today ? state.absentToday : action.absent ? [...new Set([...state.absentToday, who.employeeId])] : state.absentToday.filter((id) => id !== who.employeeId),
          swaps: action.absent ? closeSwaps((swap) => (swap.shiftId === shift.id && swap.employeeId === who.employeeId) || (swap.withShiftId === shift.id && swap.withEmployeeId === who.employeeId)) : state.swaps,
        }, log: `Marked ${nameOf(who.employeeId)} ${action.absent ? `absent (${action.reason!.toLowerCase()})` : "present"} for ${describe(shift)}`, action: "shift.absence", entityId: who.employeeId,
      };
    }
    case "coverShift": {
      const shift = managed(action.id), absent = shift?.people.find((p) => p.employeeId === action.employeeId), e = person(action.replacementId);
      if (!shift || absent?.status !== "Absent" || absent.coveredBy || !e || shift.people.some((p) => p.employeeId === e.id) || checkAssignment(shiftContext(state), shift, e).stops.length) return NOTHING;
      const hours = hoursOf(shift);
      const cover: ShiftPerson = { employeeId: e.id, status: "Planned", coverFor: absent.employeeId, overtime: { hours, amount: overtimePay(e, hours, state.shiftRules), status: "Proposed" } };
      return { next: { shifts: editShift(shift.id, (people) => [...people.map((p) => (p === absent ? { ...p, coveredBy: e.id } : p)), cover]) }, log: `${e.name} covers ${nameOf(absent.employeeId)} on ${describe(shift)}`, action: "shift.covered", entityId: e.id };
    }
    case "decideOvertime": {
      const shift = state.shifts.find((s) => s.id === action.id), cover = shift?.people.find((p) => p.employeeId === action.employeeId), e = person(action.employeeId);
      if (!may(state, "Approve payroll inputs") || state.user.employeeId === action.employeeId || !shift || !e || cover?.overtime?.status !== "Proposed") return NOTHING;
      if (action.yes && !(action.hours > 0 && action.hours <= 24)) return NOTHING;
      const period = shift.date.slice(0, 7), current = period === PERIOD.key;
      // A closed month can't take new pay: HR must start a correction or supplementary run first.
      if (action.yes && (period < PERIOD.key || (current && ["Approved", "Locked"].includes(state.run.status)))) return NOTHING;
      const amount = overtimePay(e, action.hours, state.shiftRules);
      const extra: Extra = { id: `cover-${shift.id}-${e.id}`, employeeId: e.id, kind: "Overtime, with salary", amount, hours: action.hours, note: `Cover for ${nameOf(cover.coverFor!)}, ${describe(shift)}`, period };
      return {
        next: {
          shifts: editShift(shift.id, (people) => people.map((p) => (p === cover ? { ...p, overtime: action.yes ? { hours: action.hours, amount, status: "Approved" } : { ...p.overtime!, status: "Rejected" } } : p))),
          ...(action.yes ? { inputs: mergeInput(state.inputs, rowFromExtra(extra, state.inputs.length + 2)), ...(current ? { inputConfirmed: false } : {}) } : {}),
        }, log: `${action.yes ? "Approved" : "Rejected"} cover overtime for ${e.name}`, action: "shift.overtime_decided", entityId: e.id, affectsPay: action.yes && current,
      };
    }
    case "askSwap": {
      if (action.swap.employeeId !== state.user.employeeId || !action.swap.reason.trim()) return NOTHING;
      if (state.swaps.some((s) => s.status.startsWith("Waiting") && [s.shiftId, s.withShiftId].includes(action.swap.shiftId) && [s.employeeId, s.withEmployeeId].includes(action.swap.employeeId))) return NOTHING;
      if (swapProblem(shiftContext(state), state.shifts, action.swap, person)) return NOTHING;
      const id = `W-${nextNumber(state.swaps.map((s) => s.id))}`;
      return { next: { swaps: [{ ...action.swap, reason: action.swap.reason.trim(), id, status: "Waiting for colleague" }, ...state.swaps] }, log: `Asked ${nameOf(action.swap.withEmployeeId)} to swap shifts`, action: "shift_swap.asked", entityId: action.swap.employeeId };
    }
    case "answerSwap": {
      const swap = state.swaps.find((s) => s.id === action.id);
      if (!swap || swap.status !== "Waiting for colleague" || swap.withEmployeeId !== state.user.employeeId) return NOTHING;
      return { next: { swaps: state.swaps.map((s) => (s === swap ? { ...s, status: action.yes ? "Waiting for manager" : "Declined", decidedBy: action.yes ? undefined : state.user.name } : s)) }, log: `${action.yes ? "Accepted" : "Declined"} a shift swap with ${nameOf(swap.employeeId)}`, action: "shift_swap.answered", entityId: swap.employeeId };
    }
    case "decideSwap": {
      const swap = state.swaps.find((s) => s.id === action.id);
      const a = swap && managed(swap.shiftId), b = swap && managed(swap.withShiftId);
      if (!swap || !a || !b || swap.status !== "Waiting for manager" || [swap.employeeId, swap.withEmployeeId].includes(state.user.employeeId)) return NOTHING;
      if (action.yes && swapProblem(shiftContext(state), state.shifts, swap, person)) return NOTHING;
      const replace = (shift: Shift, from: string, to: string): Shift => ({ ...shift, people: shift.people.map((p) => (p.employeeId === from ? { employeeId: to, status: "Planned" } : p)) });
      return {
        next: {
          swaps: state.swaps.map((s) => (s === swap ? { ...s, status: action.yes ? "Approved" : "Declined", decidedBy: state.user.name } : s)),
          shifts: !action.yes ? state.shifts : state.shifts.map((s) => (s === a ? replace(s, swap.employeeId, swap.withEmployeeId) : s === b ? replace(s, swap.withEmployeeId, swap.employeeId) : s)),
        }, log: `${action.yes ? "Approved" : "Declined"} the shift swap between ${nameOf(swap.employeeId)} and ${nameOf(swap.withEmployeeId)}`, action: "shift_swap.decided", entityId: swap.employeeId,
      };
    }
    case "withdrawSwap": {
      const swap = state.swaps.find((s) => s.id === action.id);
      if (!swap?.status.startsWith("Waiting") || swap.employeeId !== state.user.employeeId) return NOTHING;
      return { next: { swaps: state.swaps.map((s) => (s === swap ? { ...s, status: "Withdrawn" } : s)) }, log: "Withdrew a shift swap", action: "shift_swap.withdrawn", entityId: swap.employeeId };
    }
    case "saveGoals": {
      const old = state.goalPlans[action.employeeId];
      if (action.employeeId !== state.user.employeeId || old?.status === "Waiting for manager" || old?.status === "Agreed" || (action.submit && goalProblems(action.goals).length)) return NOTHING;
      const plan: GoalPlan = { goals: action.goals, status: action.submit ? "Waiting for manager" : "Draft", note: action.submit ? undefined : old?.note };
      return { next: { goalPlans: { ...state.goalPlans, [action.employeeId]: plan } }, log: `${action.submit ? "Sent" : "Saved"} yearly goals`, action: "goals.saved", entityId: action.employeeId };
    }
    case "decideGoals": {
      const plan = state.goalPlans[action.employeeId];
      if (plan?.status !== "Waiting for manager" || person(action.employeeId)?.managerId !== state.user.employeeId || (!action.yes && !action.note?.trim())) return NOTHING;
      return { next: { goalPlans: { ...state.goalPlans, [action.employeeId]: { ...plan, status: action.yes ? "Agreed" : "Sent back", note: action.note?.trim() || undefined } } }, log: `${action.yes ? "Agreed" : "Sent back"} the goals of ${nameOf(action.employeeId)}`, action: "goals.decided", entityId: action.employeeId };
    }
    case "calibrate": {
      const review = state.reviews.find((r) => r.employeeId === action.employeeId);
      if (!may(state, "Run the yearly review") || state.cycle.closed || !review || review.stage !== "Done" || review.employeeId === state.user.employeeId || !review.rating || review.rating === action.rating || !action.reason.trim()) return NOTHING;
      const changed = { ...review, rating: action.rating, calibration: { from: review.calibration?.from ?? review.rating, reason: action.reason.trim(), by: state.user.name, on: TODAY }, signOff: undefined, version: review.version + 1 };
      return { next: { reviews: state.reviews.map((r) => (r === review ? changed : r)) }, log: `Calibrated the rating of ${nameOf(review.employeeId)} from ${review.rating} to ${action.rating}: ${action.reason.trim()}`, action: "performance.calibrated", entityId: review.employeeId };
    }
    case "signReview": {
      const review = state.reviews.find((r) => r.employeeId === action.employeeId);
      if (!review || review.stage !== "Done" || review.signOff || review.employeeId !== state.user.employeeId || (!action.agree && !action.comment.trim())) return NOTHING;
      return { next: { reviews: state.reviews.map((r) => (r === review ? { ...r, signOff: { on: TODAY, agree: action.agree, comment: action.comment.trim() } } : r)) }, log: `Signed the yearly review, ${action.agree ? "agreed" : "disagreed"}`, action: "performance.signed", entityId: review.employeeId };
    }
    case "respondLetter": {
      const letter = state.letters.find((l) => l.id === action.id);
      if (!letter || letter.kind !== "Warning" || letter.response || letter.employeeId !== state.user.employeeId || !action.text.trim()) return NOTHING;
      return { next: { letters: state.letters.map((l) => (l === letter ? { ...l, response: { text: action.text.trim(), on: TODAY } } : l)) }, log: `Responded to letter ${letter.id}`, action: "letter.responded", entityId: letter.employeeId };
    }
    case "handover": {
      const e = person(action.id), item = HANDOVER.find((h) => h.id === action.item);
      if (!e || !item || (!e.handover && !e.nextExit)) return NOTHING;
      const manager = e.managerId === state.user.employeeId && (item.id === "work" || item.id === "property");
      if (!may(state, "Add and edit employees") && !manager && !(item.id === "pay" && may(state, "Release final pay"))) return NOTHING;
      return { next: { employees: state.employees.map((x) => (x === e ? { ...x, handover: { ...x.handover, [item.id]: action.done ? { by: state.user.name, on: TODAY } : undefined } } : x)) }, log: `${action.done ? "Ticked" : "Reopened"} "${item.name}" for ${e.name}`, action: "exit.handover", entityId: e.id };
    }
  }
}
