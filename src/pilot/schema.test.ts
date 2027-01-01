import { describe, expect, it } from "vitest";
import { QUESTIONS } from "./questions";
import { answeredCount, cleanAnswers, moduleAnswers, moduleDocId, validEmployeeId, validReviewer, validReviewerEmail } from "./schema";

describe("pilot reviewer and feedback checks", () => {
  it("normalises reviewer emails and rejects path characters", () => {
    expect(validReviewerEmail("  Reviewer@Example.COM ")).toBe(true);
    expect(validReviewerEmail("not-an-email")).toBe(false);
    expect(validReviewerEmail("a/b@example.com")).toBe(false);
  });

  it("keeps only known answers and counts the filled specialist questions", () => {
    const answers = cleanAnswers({ "home-order": "Month end starts with inputs.", other: "Need a print view.", extra: "nope", "home-dates": "x".repeat(5000) });
    expect(answers.extra).toBeUndefined();
    expect(answers["home-dates"]?.length).toBe(4000);
    expect(answeredCount(answers)).toBe(2);
    expect(moduleAnswers("home", answers)).toMatchObject({ total: 2, answered: 2 });
    expect(moduleDocId("abc", "shifts")).toBe("abc_shifts");
    expect(Object.keys(QUESTIONS).length).toBeGreaterThan(10);
  });

  it("accepts only fake employee IDs used by the pilot", () => {
    expect(validEmployeeId(null)).toBe(true);
    expect(validEmployeeId("KM-00006")).toBe(true);
    expect(validEmployeeId("KM-99999")).toBe(false);
    expect(validReviewer({ email: "hr@example.com", name: "Ada", role: "reviewer", status: "active", employeeId: null })).toBe(true);
    expect(validReviewer({ email: "hr@example.com", name: "Ada", role: "reviewer", status: "active", employeeId: "real-person" })).toBe(false);
  });
});

it("ignores stored answers that are not text, so one bad record cannot break the organiser's list", () => {
  expect(cleanAnswers({ "home-order": "Yes", other: 5 } as unknown as Record<string, string>)).toEqual({ "home-order": "Yes" });
});
