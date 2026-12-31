import { expect, it } from "vitest";
import { API, SCOPES, openApi } from "./api";

it("puts every endpoint in the OpenAPI file once, with its path parameters declared", () => {
  const { paths } = openApi();
  const ops = Object.entries(paths).flatMap(([path, m]) => Object.values(m).map((op) => ({ path, op: op as { operationId: string; parameters: { name: string }[]; security: { oauth: string[] }[] } })));
  expect(ops.length).toBe(Object.values(API).flat().length);
  expect(new Set(ops.map((o) => o.op.operationId)).size).toBe(ops.length);
  for (const { path, op } of ops) for (const [, name] of path.matchAll(/\{(\w+)\}/g)) expect(op.parameters.some((p) => p.name === name)).toBe(true);
  expect(ops.every((o) => SCOPES.includes(o.op.security[0].oauth[0]))).toBe(true);
});
