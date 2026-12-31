import { beforeAll, describe, expect, it } from "vitest";
import { IDS } from "../data/seed";
import { salaryFromTotal } from "../data/types";
import { STARTING_POLICIES, countDays } from "../leave/policy";
import { ngn } from "../payroll/money";
import { goalProblems } from "../performance/goals";
import { initialState, reducer, type Action, type AppState } from "../state/store";
import { letterPdf, pdfText } from "../ui/letter-pdf";
import { noticeRule, suggestFinalPay } from "./final-pay";
import { letterDocument, warningState } from "./letters";
import { monthlyMoves } from "./workforce";

let base: AppState;
beforeAll(() => { base = initialState(); });
const run = (state: AppState, ...steps: [string, Action][]) => steps.reduce((s, [who, action]) => reducer(reducer(s, { type: "switchUser", employeeId: who }), action), state);

describe("final pay", () => {
  it("uses the notice bands of the Labour Act", () => {
    expect([2, 3, 23, 24, 59, 60].map((months) => noticeRule(months).label)).toEqual(["1 day", "1 week", "1 week", "2 weeks", "2 weeks", "1 month"]);
  });
  it("suggests notice pay only when the company ends the job early, and pays unused leave", () => {
    const employee = { ...base.employees.find((e) => e.id === IDS.employee)!, salary: salaryFromTotal(ngn(130_000)), startDate: "2020-01-01" };
    const ask = (reason: "Resignation" | "Termination", noticeDate: string) => suggestFinalPay({ employee, exitDate: "2026-12-31", noticeDate, reason, policy: STARTING_POLICIES[0], uses: [{ policy: "annual", from: "2026-04-06", days: 12 }] });
    expect(ask("Resignation", "2026-12-31").notice.amount).toBe(0);
    expect(ask("Termination", "2026-12-31").notice.amount).toBe(ngn(130_000));
    expect(ask("Termination", "2026-12-16").notice.amount).toBe(ngn(65_000));
    expect(ask("Termination", "2026-12-01").notice.amount).toBe(0);
    expect(ask("Resignation", "2026-12-31").leave).toMatchObject({ earned: 20, used: 12, days: 8, amount: ngn(40_000) });
    const early = (exitDate: string) => suggestFinalPay({ employee, exitDate, noticeDate: exitDate, reason: "Resignation", policy: STARTING_POLICIES[0], uses: [], carriedIn: 5 }).leave;
    expect(early("2027-01-08")).toMatchObject({ carried: 5, days: 5 });
    expect(early("2027-04-30").carried).toBe(0);
  });
});

describe("letters", () => {
  it("puts the company and the recipient on the letter and makes a valid PDF", async () => {
    const letter = base.letters[0], employee = base.employees.find((e) => e.id === letter.employeeId)!;
    const d = letterDocument({ ...letter, body: Array.from({ length: 60 }, () => letter.body[0]) }, employee, base.settings.company);
    expect(d.company.name).toBe("Kolanut Mills Limited");
    expect(d.company.details).toContain("Agbara, Ogun State");
    expect(d.to).toEqual([employee.name, `Employee ID: ${employee.id}`, `${employee.role}, ${employee.department}`, employee.site]);
    const pdf = await letterPdf(d);
    expect(pdf.output().startsWith("%PDF-")).toBe(true);
    expect(pdf.getNumberOfPages()).toBeGreaterThan(1);
    expect(pdfText("₦5,000 for Ọlá")).toBe("NGN 5,000 for Olá");
  });
  it("lets only the employee answer a warning, once", () => {
    const letter = { employeeId: IDS.employee, kind: "Warning" as const, date: "2026-12-31", title: "Late", body: ["Late"], signedBy: "HR", expires: "2027-06-30" };
    let state = run(base, [IDS.hr, { type: "issueLetter", letter }]);
    const id = state.letters[0].id;
    expect(run(state, [IDS.supervisor, { type: "respondLetter", id, text: "No" }]).letters[0].response).toBeUndefined();
    state = run(state, [IDS.employee, { type: "respondLetter", id, text: "The bus broke down" }], [IDS.employee, { type: "respondLetter", id, text: "Changed" }]);
    expect(state.letters[0].response!.text).toBe("The bus broke down");
    expect([warningState(state.letters[0], "2027-06-30"), warningState(state.letters[0], "2027-07-01")]).toEqual(["Active", "Expired"]);
  });
});

describe("performance", () => {
  const goals = [50, 30, 20].map((weight, i) => ({ id: `g${i}`, title: `Goal ${i}`, measure: "A number", weight }));
  it("agrees goals between the employee and the line manager", () => {
    expect(goalProblems(goals)).toEqual([]);
    expect(goalProblems([{ ...goals[0], weight: 40 }, ...goals.slice(1)]).join()).toContain("90%");
    let state = run(base, [IDS.employee, { type: "saveGoals", employeeId: IDS.employee, goals, submit: true }]);
    expect(run(state, [IDS.hr, { type: "decideGoals", employeeId: IDS.employee, yes: true }]).goalPlans[IDS.employee].status).toBe("Waiting for manager");
    state = run(state, [IDS.supervisor, { type: "decideGoals", employeeId: IDS.employee, yes: true }]);
    expect(state.goalPlans[IDS.employee].status).toBe("Agreed");
  });
  it("keeps the first rating when HR calibrates, and asks for a new signature", () => {
    const review = base.reviews.find((r) => r.stage === "Done" && r.rating === 3 && r.employeeId !== IDS.hr)!;
    const id = review.employeeId;
    let state = run(base, [id, { type: "signReview", employeeId: id, agree: true, comment: "" }]);
    const now = () => state.reviews.find((r) => r.employeeId === id)!;
    expect(now().signOff?.agree).toBe(true);
    expect(run(state, [IDS.supervisor, { type: "calibrate", employeeId: id, rating: 4, reason: "x" }]).reviews).toBe(state.reviews);
    state = run(state, [IDS.hr, { type: "calibrate", employeeId: id, rating: 4, reason: "Same results as peers" }]);
    expect(now()).toMatchObject({ rating: 4, calibration: { from: 3 } });
    expect(now().signOff).toBeUndefined();
    expect(run(state, [id, { type: "signReview", employeeId: id, agree: false, comment: "" }]).reviews).toBe(state.reviews);
  });
});

it("skips 2027 holidays in leave counts and follows changes made in Settings", () => {
  expect(countDays("2027-03-22", "2027-03-30", "working")).toBe(6);
  expect(countDays("2027-03-22", "2027-03-30", "working", [])).toBe(8);
});

it("balances headcount with joiners and leavers each month", () => {
  const moves = monthlyMoves(base.employees);
  expect(moves).toHaveLength(12);
  for (const m of moves) expect(m.opening + m.joined - m.left).toBe(m.closing);
  expect(moves.at(-1)!.closing).toBe(base.employees.filter((e) => e.status === "Active").length);
});
