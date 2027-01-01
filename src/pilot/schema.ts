import { isValidEmail, normaliseEmail } from "../state/accounts";
import { ANSWER_LIMIT, MODULES, QUESTION_IDS, QUESTIONS } from "./questions";

export type ReviewerRole = "admin" | "reviewer";
export type ReviewerStatus = "active" | "disabled";
export interface Reviewer {
  email: string;
  name: string;
  role: ReviewerRole;
  status: ReviewerStatus;
  employeeId: string | null;
}
export interface FeedbackDoc {
  uid: string;
  email: string;
  appVersion: string;
  demoRole: string;
  answers: Record<string, string>;
  answered: number;
  submitted: boolean;
}
export interface ModuleFeedbackDoc {
  uid: string;
  email: string;
  module: string;
  answers: Record<string, string>;
  answered: number;
  total: number;
}
export interface PilotSessionDoc {
  uid: string;
  email: string;
  lastRoute: string;
  demoRole: string;
}

export const reviewerEmail = (value: string) => normaliseEmail(value);
export const validReviewerEmail = (value: string) => isValidEmail(value) && !reviewerEmail(value).includes("/");
export const validEmployeeId = (value: string | null) => value === null || (/^KM-\d{5}$/.test(value) && Number(value.slice(3)) >= 1 && Number(value.slice(3)) <= 5200);
export const moduleDocId = (uid: string, module: string) => `${uid}_${module}`;

export function clipAnswer(text: string) {
  return text.slice(0, ANSWER_LIMIT);
}

export function cleanAnswers(input: Record<string, string>, allowed = QUESTION_IDS) {
  const next: Record<string, string> = {};
  for (const id of allowed) {
    // The database rules cap the size of stored answers but do not check each one is text.
    const value: unknown = input[id];
    const text = typeof value === "string" ? clipAnswer(value) : "";
    if (text) next[id] = text;
  }
  return next;
}

export function answeredCount(answers: Record<string, string>, ids = QUESTION_IDS.filter((id) => id !== "other")) {
  return ids.filter((id) => answers[id]?.trim()).length;
}

export function moduleAnswers(module: string, answers: Record<string, string>) {
  const ids = QUESTIONS[module]?.items.map(([id]) => id) ?? [];
  return { ids, answers: cleanAnswers(answers, ids), total: ids.length, answered: answeredCount(answers, ids) };
}

export function validReviewer(reviewer: Reviewer) {
  return validReviewerEmail(reviewer.email)
    && reviewer.name.length <= 80
    && (reviewer.role === "admin" || reviewer.role === "reviewer")
    && (reviewer.status === "active" || reviewer.status === "disabled")
    && validEmployeeId(reviewer.employeeId);
}

export { MODULES, QUESTION_IDS };
