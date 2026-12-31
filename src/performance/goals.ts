export const GOAL_YEAR = 2027;
export const MIN_GOALS = 3;
export const MAX_GOALS = 5;
export interface PlannedGoal { id: string; title: string; measure: string; weight: number }
export interface GoalPlan { goals: PlannedGoal[]; status: "Draft" | "Waiting for manager" | "Sent back" | "Agreed"; note?: string }

/** Goals can go to the manager once each one can be measured and the weights add up. */
export function goalProblems(goals: PlannedGoal[]): string[] {
  const problems: string[] = [];
  if (goals.length < MIN_GOALS || goals.length > MAX_GOALS) problems.push(`Set ${MIN_GOALS} to ${MAX_GOALS} goals.`);
  goals.forEach((goal, index) => {
    if (!goal.title.trim() || !goal.measure.trim()) problems.push(`Goal ${index + 1} needs a title and a way to measure it.`);
    if (!Number.isInteger(goal.weight) || goal.weight < 5) problems.push(`Goal ${index + 1} needs a weight of at least 5%.`);
  });
  const total = goals.reduce((sum, goal) => sum + goal.weight, 0);
  if (total !== 100) problems.push(`The weights add up to ${total}%. They must add up to 100%.`);
  return problems;
}
