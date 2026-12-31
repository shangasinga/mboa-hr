import type { CompetencyResponse, NextYearGoal, ObjectiveResponse, Rating } from "./assessment";

export interface Goal { text: string; weight: number; score?: number }
export type ReviewStage = "Self-review" | "Manager review" | "Done";
export interface Review {
  employeeId: string;
  cycleYear: number;
  stage: ReviewStage;
  goals: Goal[];
  objectives: ObjectiveResponse[];
  competencies: CompetencyResponse[];
  nextYearGoals: NextYearGoal[];
  overallSelfRating?: Rating;
  overallManagerRating?: Rating;
  selfComment?: string;
  managerComment?: string;
  selfSubmittedAt?: string;
  managerSubmittedAt?: string;
  version: number;
  rating?: number;
  /** Set when HR adjusts the manager's rating so that teams are judged alike. */
  calibration?: { from: number; reason: string; by: string; on: string };
  signOff?: { on: string; agree: boolean; comment: string };
}

export const RATINGS: Record<number, string> = {
  1: "Does not meet expectations",
  2: "Partially meets expectations",
  3: "Meets expectations",
  4: "Exceeds expectations",
  5: "Outstanding",
};

export const RATING_DESCRIPTIONS: Record<Rating, string> = {
  1: "Consistently falls short of the required outcomes, job expectations and agreed goals.",
  2: "Achieves some expected outcomes, but needs support to meet all requirements consistently.",
  3: "Reliably delivers the expected outcomes and behaviours of the role.",
  4: "Frequently delivers beyond agreed goals and handles additional challenges with limited oversight.",
  5: "Consistently delivers exceptional outcomes and improves the team or company through role-model behaviour.",
};

/** Weighted average of goal scores, rounded to a rating from 1 to 5. Null until every goal is scored. */
export function rate(goals: Goal[]): Rating | null {
  const weight = goals.reduce((n, g) => n + g.weight, 0);
  if (!weight || goals.some((g) => !g.score)) return null;
  return Math.round(goals.reduce((n, g) => n + g.score! * g.weight, 0) / weight) as Rating;
}
