import { beforeAll, describe, expect, it } from "vitest";
import { IDS } from "../data/seed";
import { shiftContext, type MoreAction } from "../state/more-actions";
import { initialState, reducer, type AppState } from "../state/store";
import { checkAssignment, hoursOf, missedInARow, planned, replacementsFor, shortBy, spanOf, type Shift } from "./shifts";

let base: AppState;
beforeAll(() => { base = initialState(); });
const run = (state: AppState, ...steps: [string, MoreAction][]) => steps.reduce((s, [who, action]) => reducer(reducer(s, { type: "switchUser", employeeId: who }), action), state);
const find = (state: AppState, id: string) => state.shifts.find((s) => s.id === id)!;
const shiftOf = (state: AppState, employeeId: string, date: string) => state.shifts.find((s) => s.date === date && s.people.some((p) => p.employeeId === employeeId))!;
const person = (state: AppState, id: string) => state.employees.find((e) => e.id === id)!;
const draft = { id: "", date: "2027-01-12", name: "Late", start: "18:00", end: "02:00", breakMinutes: 60, site: "Agbara plant", department: "Production", needed: 2, notes: "" };

describe("shift times", () => {
  it("ends a night shift on the next day and takes the break off paid hours", () => {
    const [from, to] = spanOf(draft);
    expect((to - from) / 3_600_000).toBe(8);
    expect(hoursOf(draft)).toBe(7);
  });
});

describe("planning", () => {
  it("creates, edits, repeats, copies and deletes shifts", () => {
    let state = run(base, [IDS.supervisor, { type: "saveShift", shift: draft, repeat: 3 }]);
    const made = state.shifts.slice(base.shifts.length);
    expect(made.map((s) => s.date)).toEqual(["2027-01-12", "2027-01-13", "2027-01-14"]);
    state = run(state, [IDS.supervisor, { type: "saveShift", shift: { ...draft, id: made[0].id, needed: 4 } }]);
    expect(find(state, made[0].id).needed).toBe(4);
    state = run(state, [IDS.supervisor, { type: "deleteShift", id: made[0].id }]);
    expect(find(state, made[0].id)).toBeUndefined();
    const copied = run(base, [IDS.hr, { type: "copyWeek", from: "2027-01-04", site: "", department: "" }]);
    expect(copied.shifts.length).toBeGreaterThan(base.shifts.length);
    expect(run(copied, [IDS.hr, { type: "copyWeek", from: "2027-01-04", site: "", department: "" }]).shifts).toBe(copied.shifts);
  });

  it("limits managers to their own department and employees to nothing", () => {
    expect(run(base, [IDS.supervisor, { type: "saveShift", shift: { ...draft, site: "Kano plant" } }]).shifts).toBe(base.shifts);
    expect(run(base, [IDS.supervisor, { type: "saveShift", shift: { ...draft, department: "Finance" } }]).shifts).toBe(base.shifts);
    expect(run(base, [IDS.employee, { type: "saveShift", shift: draft }]).shifts).toBe(base.shifts);
    expect(run(base, [IDS.supervisor, { type: "deleteShiftType", id: "type-day" }]).shiftTypes).toBe(base.shiftTypes);
  });

  it("refuses double booking, approved leave and dates after the last day", () => {
    const state = run(base, [IDS.hr, { type: "saveShift", shift: { ...draft, date: "2026-12-31", start: "07:00", end: "12:00" } }]);
    const extra = state.shifts.at(-1)!;
    const peace = person(state, IDS.employee), own = shiftOf(state, peace.id, "2026-12-31");
    if (own.name === "Day") expect(checkAssignment(shiftContext(state), extra, peace).stops.join()).toContain("already works");
    const away = state.approvals.find((a) => a.body.kind === "leave" && a.status === "Approved" && a.body.request.from <= "2026-12-31" && a.body.request.to >= "2026-12-31")!;
    const onLeave = person(state, away.body.kind === "leave" ? away.body.request.employeeId : "");
    expect(checkAssignment(shiftContext(state), extra, onLeave).stops).toContain("is on approved leave");
    expect(run(state, [IDS.hr, { type: "assignShift", id: extra.id, employeeId: onLeave.id }]).shifts).toBe(state.shifts);
    expect(checkAssignment(shiftContext(state), extra, { ...peace, nextExit: { date: "2026-12-30", exit: {} as never } }).stops.join()).toContain("leaves on");
  });

  it("warns about short rest", () => {
    const own = shiftOf(base, IDS.employee, "2027-01-05");
    const [, end] = spanOf(own);
    const soon = new Date(end + 2 * 3_600_000).toISOString();
    const later = new Date(end + 6 * 3_600_000).toISOString();
    const next = { ...draft, date: soon.slice(0, 10), start: soon.slice(11, 16), end: later.slice(11, 16) };
    const alone = { ...base, shifts: [own] };
    const check = checkAssignment(shiftContext(alone), next, person(base, IDS.employee));
    expect(check.stops).toEqual([]);
    expect(check.warns.join()).toContain("rest");
  });
});

describe("absence and cover", () => {
  const covered = () => {
    const shift = shiftOf(base, IDS.employee, "2026-12-31");
    let state = run(base, [IDS.supervisor, { type: "shiftAbsence", id: shift.id, employeeId: IDS.employee, absent: true, reason: "Sick" }]);
    const best = replacementsFor(shiftContext(state), find(state, shift.id), state.employees)[0].employee;
    const before = shortBy(find(state, shift.id));
    state = run(state, [IDS.supervisor, { type: "coverShift", id: shift.id, employeeId: IDS.employee, replacementId: best.id }]);
    return { state, shift, best, before };
  };

  it("fills the place, links both people and marks today's absence", () => {
    const { state, shift, best, before } = covered();
    expect(before - shortBy(find(state, shift.id))).toBe(1);
    expect(find(state, shift.id).people.find((p) => p.employeeId === IDS.employee)).toMatchObject({ status: "Absent", coveredBy: best.id });
    expect(find(state, shift.id).people.at(-1)).toMatchObject({ employeeId: best.id, coverFor: IDS.employee, overtime: { status: "Proposed", hours: 7.5 } });
    expect(state.absentToday).toContain(IDS.employee);
  });

  it("sends overtime to payroll only after HR approves, once", () => {
    const { state, shift, best } = covered();
    const paid = (s: AppState) => s.inputs.filter((r) => r.employeeId === best.id && r.period === "2026-12").reduce((n, r) => n + r.overtimeOnPayroll, 0);
    expect(paid(state)).toBe(paid(base));
    const decide: MoreAction = { type: "decideOvertime", id: shift.id, employeeId: best.id, yes: true, hours: 4 };
    expect(paid(run(state, [IDS.supervisor, decide]))).toBe(paid(base));
    const approved = run(state, [IDS.hr, decide]);
    expect(paid(approved)).toBeGreaterThan(paid(base));
    expect(run(approved, [IDS.hr, decide]).inputs).toBe(approved.inputs);
    expect(run(approved, [IDS.hr, { type: "deleteShift", id: shift.id }]).shifts).toBe(approved.shifts);
    const locked = { ...state, run: { ...state.run, status: "Locked" as const } };
    expect(run(locked, [IDS.hr, decide]).inputs).toBe(locked.inputs);
  });

  it("flags someone after three missed shifts with no contact, and clears it", () => {
    const ids = base.shifts.filter((s) => s.date <= "2026-12-31" && s.people.some((p) => p.employeeId === IDS.casual)).map((s) => s.id);
    expect(ids.length).toBeGreaterThanOrEqual(3);
    const state = run(base, ...ids.map((id): [string, MoreAction] => [IDS.hr, { type: "shiftAbsence", id, employeeId: IDS.casual, absent: true, reason: "No contact" }]));
    expect(state.possibleExits.map((e) => e.employeeId)).toEqual([IDS.casual]);
    expect(missedInARow(state.shifts, IDS.casual)!.days).toBe(ids.length);
    expect(run(state, [IDS.hr, { type: "shiftAbsence", id: ids.at(-1)!, employeeId: IDS.casual, absent: false }]).possibleExits).toEqual([]);
  });
});

describe("swaps", () => {
  it("needs the colleague, then the manager, before anyone moves", () => {
    const mine = shiftOf(base, IDS.employee, "2027-01-05"), theirs = shiftOf(base, IDS.casual, "2027-01-05");
    expect(mine.id).not.toBe(theirs.id);
    // Only these two shifts, so the test is about the steps and not about rest or overlap.
    const small: AppState = { ...base, shifts: [mine, theirs] };
    const ask: MoreAction = { type: "askSwap", swap: { shiftId: mine.id, employeeId: IDS.employee, withShiftId: theirs.id, withEmployeeId: IDS.casual, reason: "School run" } };
    let state = run(small, [IDS.employee, ask]);
    const id = state.swaps[0].id;
    expect(run(state, [IDS.employee, ask]).swaps).toHaveLength(1);
    expect(run(state, [IDS.supervisor, { type: "decideSwap", id, yes: true }]).shifts).toBe(state.shifts);
    expect(run(state, [IDS.employee, { type: "answerSwap", id, yes: true }]).swaps[0].status).toBe("Waiting for colleague");
    state = run(state, [IDS.casual, { type: "answerSwap", id, yes: true }], [IDS.supervisor, { type: "decideSwap", id, yes: true }]);
    const on = (s: Shift) => planned(s).map((p) => p.employeeId);
    expect(on(find(state, mine.id))).toContain(IDS.casual);
    expect(on(find(state, theirs.id))).toContain(IDS.employee);
    expect(on(find(state, mine.id))).not.toContain(IDS.employee);
  });
});
