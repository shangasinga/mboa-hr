import { expect, it } from "vitest";
import { rate } from "./score";

it("weights goals and waits until all are scored", () => {
  expect(rate([{ text: "a", weight: 70, score: 5 }, { text: "b", weight: 30, score: 2 }])).toBe(4);
  expect(rate([{ text: "a", weight: 70, score: 5 }, { text: "b", weight: 30 }])).toBeNull();
});
