import { beforeAll, expect, it } from "vitest";
import { IDS } from "../data/seed";
import { PERIOD } from "../data/dates";
import { emptyInput } from "../payroll/inputs";
import { employeeOf } from "./approvals";
import { STARTING_ROLES, USERS } from "./permissions";
import { bankCsv, newPaymentBatch, payrollChecks, paymentInstructions } from "./payrun";
import { initialState, reducer, type Action, type AppState } from "./store";

let base: AppState;
beforeAll(() => { base = initialState(); });
const as = (state: AppState, employeeId: string) => reducer(state, { type: "switchUser", employeeId });
const run = (state: AppState, ...steps: [string, Action][]) => steps.reduce((current, [who, action]) => reducer(as(current, who), action), state);
const latest = (state: AppState) => state.approvals[0];

it("checks manual exceptions without replacing pending rows or bypassing approval", () => {
  const row = { ...emptyInput(IDS.employee, PERIOD.key, 1), unpaidDays: 1, halfPayDays: 2, bonus: 12550, note: "December adjustment" };
  const load = { type: "loadInputs", name: "Manual exception", rows: [row] } satisfies Action;
  expect(run(base, [IDS.hr, load]).pending).toBe(base.pending);
  const start = { ...base, pending: null, inputs: [], inputConfirmed: true };
  expect(run(start, [IDS.employee, load]).pending).toBeNull();
  expect(run(start, [IDS.hr, { ...load, rows: [{ ...row, unpaidDays: 99 }] }]).pending?.issues[0].kind).toBe("Invalid days");
  const staged = run(start, [IDS.hr, load], [IDS.employee, { type: "approveInputs" }]);
  expect(staged.pending?.good).toEqual([row]);
  expect(staged.inputConfirmed).toBe(false);
  expect(staged.inputs).toEqual([]);
  const approved = run(staged, [IDS.hr, { type: "approveInputs" }]);
  expect(approved.inputs).toEqual([row]);
  expect(approved.inputConfirmed).toBe(true);
  expect(run(approved, [IDS.hr, load]).pending?.issues[0].kind).toBe("Duplicate employee");
});

it("keeps shift cover approved while monthly exceptions are pending", () => {
  const row = { ...emptyInput(IDS.employee, PERIOD.key, 1), unpaidDays: 1, halfPayDays: 2, note: "Absent" };
  const shift = base.shifts.find((item) => item.date.startsWith(PERIOD.key))!;
  const cover = { employeeId: IDS.employee, status: "Planned" as const, coverFor: IDS.casual, overtime: { hours: 4, amount: 0, status: "Proposed" as const } };
  const start = { ...base, pending: null, inputs: [], shifts: [{ ...shift, people: [cover] }] };
  const waiting = run(start, [IDS.hr, { type: "loadInputs", name: "Manual exception", rows: [row] }],
    [IDS.hr, { type: "decideOvertime", id: shift.id, employeeId: IDS.employee, yes: true, hours: 4 }]);
  const overtime = waiting.inputs[0].overtimeOnPayroll;
  expect(overtime).toBeGreaterThan(0);
  const approved = run(waiting, [IDS.hr, { type: "approveInputs" }]);
  expect(approved.inputs).toMatchObject([{ unpaidDays: 1, halfPayDays: 2, overtimeOnPayroll: overtime, note: expect.stringContaining("Absent; Cover for") }]);
  expect(approved.pending).toBeNull();
});

function calculated(): AppState {
  let state = run(base, [IDS.hr, { type: "skipAllInputIssues" }], [IDS.hr, { type: "approveInputs" }], [IDS.hr, { type: "calculate" }]);
  for (const check of payrollChecks(state.run.lines).filter((item) => item.mustDecide)) state = run(state, [IDS.hr, { type: "giveReason", check: check.id, reason: "Reviewed by HR and Finance for the fake-data pilot" }]);
  return state;
}

it("starts with valid seeded leave and an immutable November snapshot", () => {
  const team = base.approvals.filter((approval) => approval.body.kind === "leave" && base.employees.find((employee) => employee.id === employeeOf(approval))?.managerId === IDS.supervisor);
  expect(new Set(team.map((approval) => approval.status))).toEqual(new Set(["Waiting", "Approved", "Rejected"]));
  expect(new Set(team.map(employeeOf)).size).toBe(team.length);
  expect(base.runHistory[0].status).toBe("Locked");
  expect(base.runHistory[0].lines.length).toBeGreaterThan(0);
});

it("moves an employee only after both managers approve and HR updates the line", () => {
  let state = base;
  const employee = state.employees.find((person) => person.id === IDS.employee)!;
  const boss = state.employees.find((person) => person.role === "Quality supervisor" && person.site === employee.site)!;
  state = run(state, [IDS.hrbp, { type: "ask", body: { kind: "transfer", employeeId: employee.id, move: { department: "Quality", site: employee.site, role: "Checker", managerId: boss.id }, effective: "2026-12-31", reason: "Skills" } }]);
  const id = latest(state).id;
  state = run(state, [IDS.supervisor, { type: "decide", id, yes: true }], [boss.id, { type: "decide", id, yes: true }]);
  expect(latest(state).status).toBe("To update");
  state = run(state, [IDS.hrbp, { type: "updateLine", id }]);
  expect(state.employees.find((person) => person.id === employee.id)!.managerId).toBe(boss.id);
});

it("requires Finance then CEO and forbids locking before both approvals", () => {
  let state = calculated();
  state = run(state, [IDS.ceo, { type: "approveCeo" }]);
  expect(state.run.status).toBe("Calculated");
  state = run(state, [IDS.hr, { type: "submitRun" }], [IDS.ceo, { type: "approveCeo" }]);
  expect(state.run.status).toBe("Waiting for Finance");
  state = run(state, [IDS.finance, { type: "approveFinance" }]);
  expect(state.run.status).toBe("Waiting for CEO");
  state = run(state, [IDS.ceo, { type: "approveCeo" }]);
  expect(state.run.status).toBe("Approved");
  state = run(state, [IDS.hr, { type: "lockRun" }]);
  expect(state.run.status).toBe("Locked");
  expect(state.run.financeApprovedBy).toBe(IDS.finance);
  expect(state.run.ceoApprovedBy).toBe(IDS.ceo);
});

it("uses immutable IDs rather than display names for separation of duties", () => {
  let state = calculated();
  state.employees = state.employees.map((employee) => employee.id === IDS.finance ? { ...employee, name: state.employees.find((person) => person.id === IDS.hr)!.name } : employee);
  state = run(state, [IDS.hr, { type: "submitRun" }], [IDS.finance, { type: "approveFinance" }]);
  expect(state.run.status).toBe("Waiting for CEO");
  state = run(state, [IDS.hr, { type: "approveFinance" }]);
  expect(state.run.status).toBe("Waiting for CEO");
});

it("releasing final pay after lock invalidates old exports and includes the new instruction", () => {
  let state = calculated();
  state = run(state, [IDS.hr, { type: "submitRun" }], [IDS.finance, { type: "approveFinance" }], [IDS.ceo, { type: "approveCeo" }], [IDS.hr, { type: "lockRun" }]);
  const leaver = state.employees.find((employee) => employee.payOnHold && employee.account && employee.bankVerifiedAt && state.run.lines.some((line) => line.employee.id === employee.id))!;
  state = run(state, [IDS.hr, { type: "recordPaymentBatch" }]);
  expect(state.run.paymentBatches[0].status).toBe("Exported");
  state = run(state, [IDS.finance, { type: "releasePay", id: leaver.id }]);
  expect(state.run.paymentBatches[0].status).toBe("Cancelled");
  const instruction = paymentInstructions(state.run, state.employees).find((row) => row.employee.id === leaver.id)!;
  expect(instruction.held).toBe(false);
  state = run(state, [IDS.hr, { type: "recordPaymentBatch" }]);
  const batch = newPaymentBatch(state.run, state.employees, IDS.hr, new Date().toISOString());
  const csv = bankCsv(state.run, state.employees, batch);
  expect(csv.rows.some((row) => row[0] === leaver.id)).toBe(true);
});

it("keeps locked history immutable and versions corrections", () => {
  let state = calculated();
  state = run(state, [IDS.hr, { type: "submitRun" }], [IDS.finance, { type: "approveFinance" }], [IDS.ceo, { type: "approveCeo" }], [IDS.hr, { type: "lockRun" }]);
  const originalSalary = state.run.lines[0].employee.salary;
  state = run(state, [IDS.hr, { type: "editEmployee", id: state.run.lines[0].employee.id, what: "bank-only correction", change: { account: "SMP-999999" } }]);
  expect(state.run.lines[0].employee.salary).toEqual(originalSalary);
  state = run(state, [IDS.hr, { type: "createCorrection", supplementary: false }]);
  expect(state.run.status).toBe("Draft");
  expect(state.run.version).toBe(2);
  expect(state.runHistory.some((run) => run.id === "run-2026-12-v1")).toBe(true);
});

it("refuses unsafe role combinations and preserves Settings access", () => {
  expect(reducer(base, { type: "saveUsers", users: USERS.map((user) => ({ ...user, role: "Employee" })), what: "" }).users).toBe(base.users);
  const hr = STARTING_ROLES["HR manager"];
  expect(reducer(base, { type: "saveRoles", roles: { ...STARTING_ROLES, "HR manager": { ...hr, permissions: [...hr.permissions, "Approve payroll as finance"] } }, what: "" }).roles).toBe(base.roles);
});

const peaceReview = (state: AppState) => state.reviews.find((review) => review.employeeId === IDS.employee)!;
const submitPeaceSelf = () => run(base, [IDS.employee, { type: "submitSelfAssessment", review: peaceReview(base) }]);
const managerDraft = (state: AppState) => {
  const review = peaceReview(state);
  return {
    ...review,
    objectives: review.objectives.map((objective) => ({ ...objective, managerRating: objective.goal ? 5 as const : undefined, managerComment: objective.goal ? "Exceeded the agreed outcome." : undefined })),
    competencies: review.competencies.map((competency) => ({ ...competency, managerRating: 4 as const, managerComment: "Examples verified." })),
    overallManagerRating: 1 as const,
    managerComment: "Excellent weighted outcomes; overall comments have been discussed.",
  };
};

it("submits an employee self-assessment with a timestamp, version and structured audit", () => {
  const before = peaceReview(base);
  const malicious = {
    ...before,
    selfComment: "My overall reflection.",
    managerComment: "Injected manager text",
    overallManagerRating: 5 as const,
    objectives: before.objectives.map((objective) => ({ ...objective, managerRating: 5 as const })),
  };
  const state = run(base, [IDS.employee, { type: "submitSelfAssessment", review: malicious }]);
  const submitted = peaceReview(state);
  expect(submitted.stage).toBe("Manager review");
  expect(submitted.selfSubmittedAt).toBeDefined();
  expect(submitted.managerSubmittedAt).toBeUndefined();
  expect(submitted.version).toBe(before.version + 1);
  expect(submitted.selfComment).toBe("My overall reflection.");
  expect(submitted.managerComment).toBeUndefined();
  expect(submitted.overallManagerRating).toBeUndefined();
  expect(submitted.objectives.every((objective) => objective.managerRating === undefined)).toBe(true);
  expect(state.audit[0].action).toBe("performance.self_submitted");
  expect(JSON.parse(state.audit[0].before!).stage).toBe("Self-review");
  expect(JSON.parse(state.audit[0].after!).stage).toBe("Manager review");
});

it("rejects self submission by the wrong actor, at the wrong stage, or without required fields", () => {
  const review = peaceReview(base);
  expect(run(base, [IDS.supervisor, { type: "submitSelfAssessment", review }]).reviews).toBe(base.reviews);
  const missingExample = { ...review, competencies: review.competencies.map((competency, index) => index === 0 ? { ...competency, examples: "" } : competency) };
  expect(run(base, [IDS.employee, { type: "submitSelfAssessment", review: missingExample }]).reviews).toBe(base.reviews);
  const submitted = submitPeaceSelf();
  expect(run(submitted, [IDS.employee, { type: "submitSelfAssessment", review: peaceReview(submitted) }]).reviews).toBe(submitted.reviews);
});

it("lets only the current line manager finish and keeps self-authored content immutable", () => {
  const submitted = submitPeaceSelf();
  const before = peaceReview(submitted);
  const wrongManager = run(submitted, [IDS.plant, { type: "submitManagerAssessment", review: managerDraft(submitted) }]);
  expect(wrongManager.reviews).toBe(submitted.reviews);

  const changedSelfText = {
    ...managerDraft(submitted),
    selfComment: "Attempted rewrite",
    nextYearGoals: [],
    objectives: managerDraft(submitted).objectives.map((objective, index) => index === 0 ? { ...objective, goal: "Attempted rewrite", achievement: "Attempted rewrite", selfRating: 1 as const } : objective),
  };
  const state = run(submitted, [IDS.supervisor, { type: "submitManagerAssessment", review: changedSelfText }]);
  const done = peaceReview(state);
  expect(done.stage).toBe("Done");
  expect(done.managerSubmittedAt).toBeDefined();
  expect(done.version).toBe(before.version + 1);
  expect(done.selfComment).toBe(before.selfComment);
  expect(done.nextYearGoals).toEqual(before.nextYearGoals);
  expect(done.objectives.map(({ goal, achievement, selfRating }) => ({ goal, achievement, selfRating }))).toEqual(before.objectives.map(({ goal, achievement, selfRating }) => ({ goal, achievement, selfRating })));
  expect(done.competencies.map(({ examples, selfRating }) => ({ examples, selfRating }))).toEqual(before.competencies.map(({ examples, selfRating }) => ({ examples, selfRating })));
  expect(done.overallManagerRating).toBe(1);
  expect(done.rating).toBe(5);
  expect(done.goals.every((goal) => goal.score === 5)).toBe(true);
  expect(state.audit[0].action).toBe("performance.manager_submitted");
  expect(JSON.parse(state.audit[0].after!).rating).toBe(5);
});

it("enforces manager required fields and locks the assessment after completion", () => {
  const submitted = submitPeaceSelf();
  const missingComment = { ...managerDraft(submitted), managerComment: "" };
  expect(run(submitted, [IDS.supervisor, { type: "submitManagerAssessment", review: missingComment }]).reviews).toBe(submitted.reviews);
  const missingObjectiveRating = managerDraft(submitted);
  missingObjectiveRating.objectives[0].managerRating = undefined;
  expect(run(submitted, [IDS.supervisor, { type: "submitManagerAssessment", review: missingObjectiveRating }]).reviews).toBe(submitted.reviews);

  const doneState = run(submitted, [IDS.supervisor, { type: "submitManagerAssessment", review: managerDraft(submitted) }]);
  const done = peaceReview(doneState);
  expect(run(doneState, [IDS.supervisor, { type: "submitManagerAssessment", review: { ...done, stage: "Manager review" } }]).reviews).toBe(doneState.reviews);
  expect(doneState.audit[0].action).toBe("performance.manager_submitted");
});

it("keeps legacy saveReview available only to yearly-review administrators", () => {
  const review = { ...peaceReview(base), selfComment: "Administrative compatibility edit" };
  expect(run(base, [IDS.supervisor, { type: "saveReview", review }]).reviews).toBe(base.reviews);
  const state = run(base, [IDS.hr, { type: "saveReview", review }]);
  expect(peaceReview(state).selfComment).toBe("Administrative compatibility edit");
  expect(state.audit[0].action).toBe("review.saved");
});

const accountEmployee = (id: string, personalEmail = "", phone = "", workEmail = ""): AppState["employees"][number] => {
  const source = base.employees[0];
  return {
    ...source,
    id,
    name: `New ${id}`,
    phone,
    profile: {
      ...source.profile,
      contacts: {
        work: { email: workEmail },
        personal: { email: personalEmail, mobile: phone },
      },
    },
  };
};
const accountFor = (state: AppState, employeeId: string) => state.users.find((user) => user.employeeId === employeeId)!;

it("automatically creates one linked Employee account and is idempotent by employeeId", () => {
  const person = accountEmployee("KM-90011", "new-person@example.invalid", "08010010011", "new-work@example.invalid");
  const action: Action = { type: "addEmployees", employees: [person] };
  const state = reducer(base, action);
  const account = accountFor(state, person.id);
  expect(state.employees.filter((employee) => employee.id === person.id)).toHaveLength(1);
  expect(state.users.filter((user) => user.employeeId === person.id)).toHaveLength(1);
  expect(account.userId).toBe(`user-${person.id}`);
  expect(account.role).toBe("Employee");
  expect(account.status).toBe("Invited");
  expect(account.invitationChannel).toBe("Email");
  expect(account.email).toBe("new-person@example.invalid");
  expect(state.audit[0].action).toBe("employee.created");

  const again = reducer(state, action);
  expect(again.employees).toBe(state.employees);
  expect(again.users).toBe(state.users);
  expect(again.users.filter((user) => user.employeeId === person.id)).toHaveLength(1);
});

it("creates SMS and Pending contact details accounts from the available contacts", () => {
  const sms = accountEmployee("KM-90012", "", "08010010012", "sms-work@example.invalid");
  const pending = accountEmployee("KM-90013", "", "", "pending-work@example.invalid");
  const state = reducer(base, { type: "addEmployees", employees: [sms, pending] });
  expect(accountFor(state, sms.id)).toMatchObject({ role: "Employee", status: "Invited", invitationChannel: "SMS", email: "sms-work@example.invalid" });
  expect(accountFor(state, pending.id)).toMatchObject({ role: "Employee", status: "Pending contact details", email: "pending-work@example.invalid" });
  expect(accountFor(state, pending.id).invitationChannel).toBeUndefined();
});

it("atomically rejects normalised email and phone duplicates without creating accounts", () => {
  const firstPerson = accountEmployee("KM-90014", "duplicate@example.invalid", "08010010014", "first-work@example.invalid");
  const first = reducer(base, { type: "addEmployees", employees: [firstPerson] });
  const sameEmail = accountEmployee("KM-90015", " DUPLICATE@Example.INVALID ", "08010010015", "second-work@example.invalid");
  const emailResult = reducer(first, { type: "addEmployees", employees: [sameEmail] });
  expect(emailResult.runError).toContain("email");
  expect(emailResult.employees).toBe(first.employees);
  expect(emailResult.users).toBe(first.users);
  expect(emailResult.users.some((user) => user.employeeId === sameEmail.id)).toBe(false);

  const samePhone = accountEmployee("KM-90016", "other@example.invalid", "+234 801 001 0014", "third-work@example.invalid");
  const phoneResult = reducer(first, { type: "addEmployees", employees: [samePhone] });
  expect(phoneResult.runError).toContain("phone");
  expect(phoneResult.users).toBe(first.users);
});

it("rejects a colliding batch rather than partially adding employees or accounts", () => {
  const one = accountEmployee("KM-90017", "batch-one@example.invalid", "08010010017", "batch-one-work@example.invalid");
  const two = accountEmployee("KM-90018", "batch-two@example.invalid", "08010010017", "batch-two-work@example.invalid");
  const state = reducer(base, { type: "addEmployees", employees: [one, two] });
  expect(state.runError).toContain("phone");
  expect(state.employees).toBe(base.employees);
  expect(state.users).toBe(base.users);
});

it("enforces invitation expiry, resend, simulated activation, suspension and restoration with audits", () => {
  const person = accountEmployee("KM-90019", "lifecycle@example.invalid", "08010010019", "lifecycle-work@example.invalid");
  let state = reducer(base, { type: "addEmployees", employees: [person] });
  const userId = accountFor(state, person.id).userId;
  const expired = reducer(state, { type: "activateAccount", userId, at: "2027-01-07T09:00:00.000Z" });
  expect(expired.runError).toContain("expired");
  expect(expired.users).toBe(state.users);

  state = reducer(state, { type: "resendInvitation", userId, at: "2027-01-08T09:00:00.000Z" });
  expect(accountFor(state, person.id).invitationExpiresAt).toBe("2027-01-15T09:00:00.000Z");
  expect(state.audit[0].action).toBe("account.invitation_resent");
  state = reducer(state, { type: "activateAccount", userId, at: "2027-01-09T09:00:00.000Z" });
  expect(accountFor(state, person.id)).toMatchObject({ status: "Active", activatedAt: "2027-01-09T09:00:00.000Z", userId, role: "Employee" });
  state = reducer(state, { type: "suspendAccount", userId });
  expect(accountFor(state, person.id).status).toBe("Suspended");
  state = reducer(state, { type: "restoreAccount", userId });
  expect(accountFor(state, person.id).status).toBe("Active");
  expect(state.audit.slice(0, 3).map((entry) => entry.action)).toEqual(["account.restored", "account.suspended", "account.activated"]);
});

it("restores an unactivated suspended account to Invited", () => {
  const person = accountEmployee("KM-90020", "invited-restore@example.invalid", "08010010020");
  let state = reducer(base, { type: "addEmployees", employees: [person] });
  const userId = accountFor(state, person.id).userId;
  state = reducer(state, { type: "suspendAccount", userId });
  state = reducer(state, { type: "restoreAccount", userId });
  expect(accountFor(state, person.id).status).toBe("Invited");
});

it("assigns and verifies work email without changing identity, role, personal email or histories", () => {
  const person = accountEmployee("KM-90021", "retained-personal@example.invalid", "08010010021", "old-work@example.invalid");
  let state = reducer(base, { type: "addEmployees", employees: [person] });
  const userId = accountFor(state, person.id).userId;
  state = reducer(state, { type: "saveUsers", users: state.users.map((user) => user.userId === userId ? { ...user, role: "Finance head", label: "Finance head" } : user), what: "Assigned Finance head" });
  const beforeUser = accountFor(state, person.id);
  const beforeEmployee = state.employees.find((employee) => employee.id === person.id)!;
  state = reducer(state, { type: "updateWorkEmail", userId, email: " NEW-WORK@Example.INVALID " });
  expect(accountFor(state, person.id)).toMatchObject({ userId, role: "Finance head", email: "new-work@example.invalid", workEmailVerifiedAt: undefined });
  state = reducer(state, { type: "verifyAccountContact", userId, contact: "workEmail", at: "2027-01-10T09:00:00.000Z" });
  const afterUser = accountFor(state, person.id);
  const afterEmployee = state.employees.find((employee) => employee.id === person.id)!;
  expect(afterUser.workEmailVerifiedAt).toBe("2027-01-10T09:00:00.000Z");
  expect(afterUser.userId).toBe(beforeUser.userId);
  expect(afterUser.employeeId).toBe(beforeUser.employeeId);
  expect(afterUser.role).toBe("Finance head");
  expect(afterEmployee.profile?.contacts?.personal?.email).toBe("retained-personal@example.invalid");
  expect(afterEmployee.profile?.contacts?.work?.email).toBe("new-work@example.invalid");
  expect(afterEmployee.workHistory).toBe(beforeEmployee.workHistory);
  expect(afterEmployee.salaryHistory).toBe(beforeEmployee.salaryHistory);
  expect(afterEmployee.employmentHistory).toBe(beforeEmployee.employmentHistory);
  expect(state.audit[0].action).toBe("account.contact_verified");
});

it("updates and verifies personal contacts while preserving work contact state", () => {
  const person = accountEmployee("KM-90022", "", "", "pending-contact-work@example.invalid");
  let state = reducer(base, { type: "addEmployees", employees: [person] });
  const userId = accountFor(state, person.id).userId;
  state = reducer(state, { type: "updateAccountContact", userId, contact: "phone", value: "08010010022", at: "2027-01-11T09:00:00.000Z" });
  expect(accountFor(state, person.id)).toMatchObject({ status: "Invited", invitationChannel: "SMS", userId });
  state = reducer(state, { type: "verifyAccountContact", userId, contact: "phone", at: "2027-01-12T09:00:00.000Z" });
  expect(accountFor(state, person.id).phoneVerifiedAt).toBe("2027-01-12T09:00:00.000Z");
  expect(state.employees.find((employee) => employee.id === person.id)?.phone).toBe("08010010022");
  expect(state.employees.find((employee) => employee.id === person.id)?.profile?.contacts?.work?.email).toBe("pending-contact-work@example.invalid");
  expect(state.audit[0].action).toBe("account.contact_verified");
});

const exitRecord = { reason: "Resignation" as const, noticePay: 0, accruedLeavePay: 0, terminationCompensation: 0, outstandingAdvance: 0, notes: "" };

const askExit = (employeeId: string, effective: string, exit = exitRecord): Action => ({ type: "ask", body: { kind: "exit", employeeId, effective, reason: exit.reason, exit } });
const who = (state: AppState, id: string) => state.employees.find((person) => person.id === id)!;

it("needs two people for an exit, then stops access and holds pay", () => {
  let state = run(base, [IDS.supervisor, askExit(IDS.employee, "2026-12-31", { ...exitRecord, noticePay: 5_000 })]);
  const id = latest(state).id;
  expect(latest(state).steps.map((step) => Boolean(step.by))).toEqual([true, false]);
  expect(run(state, [IDS.supervisor, { type: "decide", id, yes: true }]).approvals[0].status).toBe("Waiting");
  expect(run(state, [IDS.employee, { type: "withdraw", id }]).approvals[0].status).toBe("Waiting");
  state = run(state, [IDS.hr, { type: "decide", id, yes: true }]);
  expect(who(state, IDS.employee)).toMatchObject({ status: "Left", payOnHold: true });
  expect(accountFor(state, IDS.employee).status).toBe("Suspended");
  expect(state.inputs.find((row) => row.employeeId === IDS.employee && row.period === "2026-12")!.noticePay).toBe(5_000);
  expect(run(state, [IDS.hr, { type: "releasePay", id: IDS.employee }]).runError).toContain("Finance");
  expect(run(state, [IDS.finance, { type: "releasePay", id: IDS.employee }]).runError).toContain("checklist");
  for (const item of ["work", "property", "pay"] as const) state = run(state, [IDS.hr, { type: "handover", id: IDS.employee, item, done: true }]);
  expect(who(run(state, [IDS.finance, { type: "releasePay", id: IDS.employee }]), IDS.employee).payOnHold).toBe(false);
});

it("keeps someone working until a later last day, then frees their shifts", () => {
  let state = run(base, [IDS.hr, askExit(IDS.employee, "2027-01-05")]);
  state = run(state, [IDS.supervisor, { type: "decide", id: latest(state).id, yes: true }]);
  expect(who(state, IDS.employee).status).toBe("Active");
  expect(accountFor(state, IDS.employee).status).toBe("Active");
  const booked = (s: AppState) => s.shifts.filter((shift) => shift.people.some((person) => person.employeeId === IDS.employee)).map((shift) => shift.date);
  expect(booked(state).some((date) => date > "2027-01-05")).toBe(true);
  expect(who(run(state, [IDS.hr, { type: "cancelExit", id: IDS.employee }]), IDS.employee).nextExit).toBeUndefined();
  state = run(state, [IDS.hr, { type: "completeExit", id: IDS.employee }]);
  expect(who(state, IDS.employee).status).toBe("Left");
  expect(booked(state).every((date) => date <= "2027-01-05")).toBe(true);
});

it("sends an HR manager's exit to the CEO and never removes the last Settings administrator", () => {
  const state = run(base, [IDS.hrbp, askExit(IDS.hr, "2026-12-31")], [IDS.ceo, { type: "decide", id: `A-${101 + base.approvals.length}`, yes: true }]);
  expect(who(state, IDS.hr).status).toBe("Active");
  expect(state.runError).toContain("Settings");
  expect(run(base, [IDS.casual, askExit(IDS.employee, "2026-12-31")]).approvals).toBe(base.approvals);
});

it("cancels approved leave only before it starts and only for permitted people", () => {
  const request = { employeeId: IDS.employee, policy: "annual" as const, from: "2027-02-01", to: "2027-02-02", days: 2, hasDocument: false };
  let state = run(base, [IDS.employee, { type: "ask", body: { kind: "leave", request } }]);
  const id = latest(state).id;
  state = run(state, [IDS.supervisor, { type: "decide", id, yes: true }]);
  expect(latest(state).status).toBe("Approved");
  expect(latest(run(state, [IDS.casual, { type: "withdraw", id }])).status).toBe("Approved");
  expect(latest(run(state, [IDS.employee, { type: "withdraw", id }])).status).toBe("Withdrawn");
  const started = { ...state, approvals: state.approvals.map((approval) => approval.id === id ? { ...approval, body: { kind: "leave" as const, request: { ...request, from: "2026-12-31" } } } : approval) };
  expect(latest(run(started, [IDS.employee, { type: "withdraw", id }])).status).toBe("Approved");
});

it("blocks shift, letter, policy, input and review-cycle changes without permission", () => {
  const blocked = run(base,
    [IDS.employee, { type: "setShift", team: "Team A", week: 0, shift: "Rest" }],
    [IDS.employee, { type: "closeCycle" }],
    [IDS.employee, { type: "removeExtra", id: base.inputs[0].id }],
    [IDS.employee, { type: "savePolicy", policy: { ...base.leavePolicies[0], carryOver: 20 } }],
    [IDS.employee, { type: "issueLetter", letter: { ...base.letters[0] } }]);
  expect(blocked.rotation).toBe(base.rotation);
  expect(blocked.cycle).toBe(base.cycle);
  expect(blocked.inputs).toBe(base.inputs);
  expect(blocked.leavePolicies).toBe(base.leavePolicies);
  expect(blocked.letters).toBe(base.letters);
});

it("keeps the last active Settings administrator protected during account suspension", () => {
  const hr = base.users.find((user) => user.employeeId === IDS.hr)!;
  const state = reducer(base, { type: "suspendAccount", userId: hr.userId });
  expect(state.users).toBe(base.users);
  expect(state.runError).toContain("At least one active user");
});
