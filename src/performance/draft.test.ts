import { afterEach, expect, it, vi } from "vitest";
import { createDefaultAssessment } from "./assessment";
import { browserSessionStorage, clearDraft, createDraftStore, draftKey, loadDraft, saveDraft, type DraftStorage } from "./draft";

class MemoryStorage implements DraftStorage {
  values = new Map<string, string>();
  getItem(key: string) { return this.values.get(key) ?? null; }
  setItem(key: string, value: string) { this.values.set(key, value); }
  removeItem(key: string) { this.values.delete(key); }
}

afterEach(() => vi.unstubAllGlobals());

it("loads, saves and clears drafts by employee and cycle", () => {
  const storage = new MemoryStorage();
  const drafts = createDraftStore(storage);
  const review = createDefaultAssessment("employee-1", 2026);
  review.objectives[0].goal = "Session-only goal";
  expect(drafts.save(review.employeeId, review.cycleYear, review)).toBe(true);
  expect(storage.values.has(draftKey("employee-1", 2026))).toBe(true);
  expect(drafts.load("employee-1", 2026)).toEqual(review);
  expect(drafts.load("employee-1", 2027)).toBeNull();
  expect(drafts.load("employee-2", 2026)).toBeNull();
  expect(drafts.clear("employee-1", 2026)).toBe(true);
  expect(drafts.load("employee-1", 2026)).toBeNull();
});

it("rejects mismatched identities and malformed stored data without throwing", () => {
  const storage = new MemoryStorage();
  const drafts = createDraftStore(storage);
  const review = createDefaultAssessment("employee-1", 2026);
  expect(drafts.save("employee-2", 2026, review)).toBe(false);
  storage.setItem(draftKey("employee-1", 2026), "not json");
  expect(drafts.load("employee-1", 2026)).toBeNull();
  storage.setItem(draftKey("employee-1", 2026), JSON.stringify({ review: { ...review, employeeId: "employee-3" } }));
  expect(drafts.load("employee-1", 2026)).toBeNull();
});

it("contains storage security and quota failures", () => {
  const storage: DraftStorage = {
    getItem() { throw new Error("Storage denied"); },
    setItem() { throw new Error("Quota exceeded"); },
    removeItem() { throw new Error("Storage denied"); },
  };
  const drafts = createDraftStore(storage);
  const review = createDefaultAssessment("employee-1", 2026);
  expect(drafts.load("employee-1", 2026)).toBeNull();
  expect(drafts.save("employee-1", 2026, review)).toBe(false);
  expect(drafts.clear("employee-1", 2026)).toBe(false);
  expect(createDraftStore(null).save("employee-1", 2026, review)).toBe(false);
});

it("uses browser sessionStorage in the browser helpers and is safe outside a browser", () => {
  const review = createDefaultAssessment("employee-1", 2026);
  expect(browserSessionStorage()).toBeNull();
  expect(loadDraft("employee-1", 2026)).toBeNull();
  expect(saveDraft("employee-1", 2026, review)).toBe(false);
  expect(clearDraft("employee-1", 2026)).toBe(false);

  const storage = new MemoryStorage();
  vi.stubGlobal("window", { sessionStorage: storage });
  expect(browserSessionStorage()).toBe(storage);
  expect(saveDraft("employee-1", 2026, review)).toBe(true);
  expect(loadDraft("employee-1", 2026)).toEqual(review);
  expect(clearDraft("employee-1", 2026)).toBe(true);
  expect(loadDraft("employee-1", 2026)).toBeNull();
});
