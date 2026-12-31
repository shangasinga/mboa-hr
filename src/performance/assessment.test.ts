import { expect, it } from "vitest";
import { IDS, inYearlyReview, makeEmployees, makeReviews } from "../data/seed";
import { RATINGS, RATING_DESCRIPTIONS, rate, type Review } from "./score";
import { COMPETENCIES, MAX_NEXT_YEAR_GOALS, MAX_OBJECTIVES, assessmentCompletion, createDefaultAssessment, emptyNextYearGoal, emptyObjective, legacyGoalsFromObjectives, legacyRatingFromObjectives, validateAssessment, validateManagerAssessment, validateSelfAssessment } from "./assessment";

function completeSelfAssessment(): Review {
  const review = createDefaultAssessment("employee-1", 2026);
  review.objectives[0] = { ...review.objectives[0], goal: "Improve service reliability", achievement: "Reduced repeat incidents by 20%.", selfRating: 4 };
  review.competencies = review.competencies.map((competency) => ({ ...competency, examples: "A specific work example.", selfRating: 3 }));
  review.nextYearGoals[0] = { ...review.nextYearGoals[0], title: "Improve monitoring", description: "Introduce useful service dashboards.", intendedOutcome: "Review exceptions daily." };
  review.overallSelfRating = 4;
  return review;
}

it("creates a stable default assessment with all five competencies", () => {
  const review = createDefaultAssessment("employee-1", 2026, [{ text: "Legacy goal", weight: 100, score: 5 }]);
  expect(review.stage).toBe("Self-review");
  expect(review.cycleYear).toBe(2026);
  expect(review.objectives).toHaveLength(MAX_OBJECTIVES);
  expect(review.objectives.every((objective) => !objective.goal && !objective.achievement && !objective.selfRating)).toBe(true);
  expect(review.competencies.map((item) => item.competency)).toEqual(COMPETENCIES.map((item) => item.id));
  expect(review.nextYearGoals).toHaveLength(1);
  expect(review.goals).toEqual([{ text: "Legacy goal", weight: 100, score: undefined }]);
  expect(review.version).toBe(1);
});

it("exposes the complete five-point rating scale and descriptions", () => {
  expect(RATINGS).toEqual({
    1: "Does not meet expectations",
    2: "Partially meets expectations",
    3: "Meets expectations",
    4: "Exceeds expectations",
    5: "Outstanding",
  });
  expect(Object.keys(RATING_DESCRIPTIONS)).toHaveLength(5);
  expect(Object.values(RATING_DESCRIPTIONS).every((description) => description.length > 40)).toBe(true);
});

it("validates all required self-assessment fields while allowing empty objective slots", () => {
  const empty = createDefaultAssessment("employee-1", 2026);
  expect(validateSelfAssessment(empty).length).toBeGreaterThanOrEqual(12);
  const complete = completeSelfAssessment();
  expect(validateSelfAssessment(complete)).toEqual([]);
  expect(assessmentCompletion(complete)).toEqual({ completedObjectives: 1, completedCompetencies: 5, completedNextYearGoals: 1, selfComplete: true, managerComplete: false });
  complete.objectives[1] = { ...complete.objectives[1], goal: "Partially complete" };
  expect(validateSelfAssessment(complete)).toContain("Complete Objective 2, including its goal, achievement and self-rating.");
});

it("enforces objective and preliminary-goal limits and rating ranges", () => {
  const review = completeSelfAssessment();
  review.objectives.push(emptyObjective("objective-11"));
  review.nextYearGoals.push(...Array.from({ length: 4 }, (_, index) => emptyNextYearGoal(`next-${index + 2}`)));
  expect(validateSelfAssessment(review)).toEqual(expect.arrayContaining([
    `Use no more than ${MAX_OBJECTIVES} objectives.`,
    `Use no more than ${MAX_NEXT_YEAR_GOALS} preliminary goals.`,
  ]));
  const invalid = completeSelfAssessment();
  invalid.overallSelfRating = 9 as Review["overallSelfRating"];
  expect(validateSelfAssessment(invalid)).toContain("Select an overall self-rating from 1 to 5.");
});

it("requires manager ratings for completed objectives and an overall assessment", () => {
  const review = completeSelfAssessment();
  expect(validateManagerAssessment(review)).toEqual([
    "Add a manager rating for Objective 1.",
    "Select an overall manager rating from 1 to 5.",
    "Add an overall manager comment.",
  ]);
  review.objectives[0].managerRating = 5;
  review.overallManagerRating = 4;
  review.managerComment = "Strong, evidence-backed delivery.";
  expect(validateManagerAssessment(review)).toEqual([]);
  review.stage = "Manager review";
  expect(validateAssessment(review)).toEqual([]);
  review.stage = "Done";
  expect(validateAssessment(review)).toEqual([]);
  expect(assessmentCompletion(review).managerComplete).toBe(true);
});

it("converts objectives to weighted legacy goals without changing the weighted rating", () => {
  const review = completeSelfAssessment();
  review.objectives[1] = { ...review.objectives[1], goal: "Improve documentation", achievement: "Published the new runbook.", selfRating: 4 };
  review.objectives[0].managerRating = 5;
  review.objectives[1].managerRating = 2;
  const weights = [70, 30];
  expect(legacyGoalsFromObjectives(review.objectives, weights)).toEqual([
    { text: "Improve service reliability", weight: 70, score: 5 },
    { text: "Improve documentation", weight: 30, score: 2 },
  ]);
  expect(legacyRatingFromObjectives(review.objectives, weights)).toBe(4);
  expect(legacyRatingFromObjectives(review.objectives, weights)).toBe(rate(legacyGoalsFromObjectives(review.objectives, weights)));
});

it("seeds eligible reviews deterministically with stage-appropriate timestamps", () => {
  const employees = makeEmployees(100);
  const reviews = makeReviews(employees);
  expect(reviews).toEqual(makeReviews(employees));
  expect(reviews.every((review) => inYearlyReview(employees.find((employee) => employee.id === review.employeeId)!))).toBe(true);
  for (const review of reviews) {
    expect(review.competencies).toHaveLength(5);
    if (review.stage === "Self-review") expect(review.selfSubmittedAt).toBeUndefined();
    if (review.stage === "Manager review") {
      expect(review.selfSubmittedAt).toBeDefined();
      expect(review.managerSubmittedAt).toBeUndefined();
    }
    if (review.stage === "Done") {
      expect(review.selfSubmittedAt).toBeDefined();
      expect(review.managerSubmittedAt).toBeDefined();
      expect(review.rating).toBe(rate(review.goals));
    }
    if (review.employeeId !== IDS.employee) {
      expect(review.objectives).toHaveLength(3);
      expect(review.nextYearGoals).toHaveLength(1);
    }
  }
});

it("gives Peace six fictional BMS objectives, four FY2027 goals and four empty slots", () => {
  const peace = makeReviews(makeEmployees(20)).find((review) => review.employeeId === IDS.employee)!;
  expect(peace.stage).toBe("Self-review");
  expect(peace.selfSubmittedAt).toBeUndefined();
  expect(peace.objectives).toHaveLength(10);
  expect(peace.objectives.filter((objective) => objective.goal)).toHaveLength(6);
  expect(peace.objectives.slice(6).every((objective) => !objective.goal && !objective.achievement && !objective.selfRating)).toBe(true);
  expect(peace.objectives.slice(0, 6).map((objective) => objective.goal).join(" ")).toMatch(/BMS|HVAC|sensors|energy|infrastructure|operators/);
  expect(peace.nextYearGoals).toHaveLength(4);
  expect(peace.nextYearGoals.every((goal) => goal.title && goal.description && goal.intendedOutcome)).toBe(true);
  expect(peace.goals.reduce((sum, goal) => sum + goal.weight, 0)).toBe(100);
});
