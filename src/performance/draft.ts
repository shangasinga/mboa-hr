import type { Review } from "./score";

export interface DraftStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface AssessmentDraftStore {
  load(employeeId: string, cycleYear: number): Review | null;
  save(employeeId: string, cycleYear: number, review: Review): boolean;
  clear(employeeId: string, cycleYear: number): boolean;
}

interface StoredDraft { review: Review; savedAt: string }

export const draftKey = (employeeId: string, cycleYear: number) => `performance-assessment:${employeeId}:${cycleYear}`;

export function browserSessionStorage(): DraftStorage | null {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

export function createDraftStore(storage: DraftStorage | null): AssessmentDraftStore {
  return {
    load(employeeId, cycleYear) {
      if (!storage) return null;
      try {
        const raw = storage.getItem(draftKey(employeeId, cycleYear));
        if (!raw) return null;
        const draft = JSON.parse(raw) as StoredDraft;
        if (draft.review?.employeeId !== employeeId || draft.review.cycleYear !== cycleYear) return null;
        return draft.review;
      } catch {
        return null;
      }
    },
    save(employeeId, cycleYear, review) {
      if (!storage || review.employeeId !== employeeId || review.cycleYear !== cycleYear) return false;
      try {
        const draft: StoredDraft = { review, savedAt: new Date().toISOString() };
        storage.setItem(draftKey(employeeId, cycleYear), JSON.stringify(draft));
        return true;
      } catch {
        return false;
      }
    },
    clear(employeeId, cycleYear) {
      if (!storage) return false;
      try {
        storage.removeItem(draftKey(employeeId, cycleYear));
        return true;
      } catch {
        return false;
      }
    },
  };
}

export function loadDraft(employeeId: string, cycleYear: number): Review | null {
  return createDraftStore(browserSessionStorage()).load(employeeId, cycleYear);
}

export function saveDraft(employeeId: string, cycleYear: number, review: Review): boolean {
  return createDraftStore(browserSessionStorage()).save(employeeId, cycleYear, review);
}

export function clearDraft(employeeId: string, cycleYear: number): boolean {
  return createDraftStore(browserSessionStorage()).clear(employeeId, cycleYear);
}
