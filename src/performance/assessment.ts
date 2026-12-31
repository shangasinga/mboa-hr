import { rate, type Goal, type Review } from "./score";

export type Rating = 1 | 2 | 3 | 4 | 5;
export type CompetencyId = "own-excel" | "customers" | "partnerships" | "thinking" | "growth";

export interface ObjectiveResponse {
  id: string;
  goal: string;
  achievement: string;
  selfRating?: Rating;
  managerRating?: Rating;
  managerComment?: string;
}

export interface CompetencyResponse {
  competency: CompetencyId;
  examples: string;
  selfRating?: Rating;
  managerRating?: Rating;
  managerComment?: string;
}

export interface NextYearGoal {
  id: string;
  title: string;
  description: string;
  intendedOutcome?: string;
}

export const MAX_OBJECTIVES = 10;
export const MAX_NEXT_YEAR_GOALS = 4;
export const COMPETENCIES: readonly { id: CompetencyId; name: string }[] = [
  { id: "own-excel", name: "Own and excel" },
  { id: "customers", name: "Place customers first" },
  { id: "partnerships", name: "Build strong partnerships" },
  { id: "thinking", name: "Think critically and creatively" },
  { id: "growth", name: "Prioritize continuous growth" },
];

export const emptyObjective = (id: string): ObjectiveResponse => ({ id, goal: "", achievement: "" });
export const emptyNextYearGoal = (id: string): NextYearGoal => ({ id, title: "", description: "" });
export const isRating = (value: unknown): value is Rating => Number.isInteger(value) && Number(value) >= 1 && Number(value) <= 5;

export function createDefaultAssessment(employeeId: string, cycleYear: number, goals: Goal[] = []): Review {
  return {
    employeeId,
    cycleYear,
    stage: "Self-review",
    goals: goals.map((goal) => ({ ...goal, score: undefined })),
    objectives: Array.from({ length: MAX_OBJECTIVES }, (_, index) => emptyObjective(`objective-${index + 1}`)),
    competencies: COMPETENCIES.map(({ id }) => ({ competency: id, examples: "" })),
    nextYearGoals: [emptyNextYearGoal("next-1")],
    version: 1,
  };
}

const hasText = (value: string | undefined) => Boolean(value?.trim());
const objectiveStarted = (objective: ObjectiveResponse) => hasText(objective.goal) || hasText(objective.achievement) || objective.selfRating !== undefined;
const objectiveComplete = (objective: ObjectiveResponse) => hasText(objective.goal) && hasText(objective.achievement) && isRating(objective.selfRating);
const nextYearStarted = (goal: NextYearGoal) => hasText(goal.title) || hasText(goal.description) || hasText(goal.intendedOutcome);
const nextYearComplete = (goal: NextYearGoal) => hasText(goal.title) && hasText(goal.description);

function validateLimits(review: Review): string[] {
  const errors: string[] = [];
  if (review.objectives.length > MAX_OBJECTIVES) errors.push(`Use no more than ${MAX_OBJECTIVES} objectives.`);
  if (review.nextYearGoals.length > MAX_NEXT_YEAR_GOALS) errors.push(`Use no more than ${MAX_NEXT_YEAR_GOALS} preliminary goals.`);
  return errors;
}

export function validateSelfAssessment(review: Review): string[] {
  const errors = validateLimits(review);
  if (review.competencies.length !== COMPETENCIES.length) errors.push("Provide exactly five competencies.");
  if (!review.objectives.some(objectiveComplete)) errors.push("Complete at least one objective with a goal, achievement and self-rating.");
  review.objectives.forEach((objective, index) => {
    if (objectiveStarted(objective) && !objectiveComplete(objective)) errors.push(`Complete Objective ${index + 1}, including its goal, achievement and self-rating.`);
  });
  for (const definition of COMPETENCIES) {
    const matches = review.competencies.filter((item) => item.competency === definition.id);
    if (matches.length !== 1 || !isRating(matches[0]?.selfRating)) errors.push(`Rate ${definition.name}.`);
    if (matches.length !== 1 || !hasText(matches[0]?.examples)) errors.push(`Add an example for ${definition.name}.`);
  }
  if (!review.nextYearGoals.some(nextYearComplete)) errors.push("Add at least one preliminary goal with a title and description.");
  review.nextYearGoals.forEach((goal, index) => {
    if (nextYearStarted(goal) && !nextYearComplete(goal)) errors.push(`Complete preliminary goal ${index + 1} with a title and description.`);
  });
  if (!isRating(review.overallSelfRating)) errors.push("Select an overall self-rating from 1 to 5.");
  return errors;
}

export function validateManagerAssessment(review: Review): string[] {
  const errors = validateLimits(review);
  review.objectives.forEach((objective, index) => {
    if (objectiveComplete(objective) && !isRating(objective.managerRating)) errors.push(`Add a manager rating for Objective ${index + 1}.`);
  });
  if (!isRating(review.overallManagerRating)) errors.push("Select an overall manager rating from 1 to 5.");
  if (!hasText(review.managerComment)) errors.push("Add an overall manager comment.");
  return errors;
}

export interface AssessmentCompletion {
  completedObjectives: number;
  completedCompetencies: number;
  completedNextYearGoals: number;
  selfComplete: boolean;
  managerComplete: boolean;
}

export function assessmentCompletion(review: Review): AssessmentCompletion {
  return {
    completedObjectives: review.objectives.filter(objectiveComplete).length,
    completedCompetencies: review.competencies.filter((item) => isRating(item.selfRating) && hasText(item.examples)).length,
    completedNextYearGoals: review.nextYearGoals.filter(nextYearComplete).length,
    selfComplete: validateSelfAssessment(review).length === 0,
    managerComplete: validateSelfAssessment(review).length === 0 && validateManagerAssessment(review).length === 0,
  };
}

export function validateAssessment(review: Review): string[] {
  return review.stage === "Self-review" ? validateLimits(review) : review.stage === "Manager review" ? validateSelfAssessment(review) : [...validateSelfAssessment(review), ...validateManagerAssessment(review)];
}

/** Converts completed objectives to the weighted goals used by legacy compensation. */
export function legacyGoalsFromObjectives(objectives: ObjectiveResponse[], weights: readonly number[] = []): Goal[] {
  return objectives.flatMap((objective, index) => {
    if (!objectiveComplete(objective) || !isRating(objective.managerRating)) return [];
    const supplied = weights[index];
    return [{ text: objective.goal.trim(), weight: Number.isFinite(supplied) && supplied > 0 ? supplied : 1, score: objective.managerRating }];
  });
}

export function legacyRatingFromObjectives(objectives: ObjectiveResponse[], weights: readonly number[] = []): Rating | null {
  return rate(legacyGoalsFromObjectives(objectives, weights));
}
