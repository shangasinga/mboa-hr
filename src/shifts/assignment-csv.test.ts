import { beforeAll, expect, it } from "vitest";
import { IDS } from "../data/seed";
import { parseCsv } from "../payroll/inputs";
import { initialState, reducer, type AppState } from "../state/store";
import { previewAssignments, scheduleCsv } from "./assignment-csv";
import type { Shift } from "./shifts";

const day: Shift = { id: "S-1", date: "2027-01-12", name: 'Day, "A"', start: "06:00", end: "14:00", breakMinutes: 30, site: "Agbara plant", department: "Production", needed: 2, notes: "", people: [] };
const header = "shift_id,employee_id\n";
let state: AppState;
beforeAll(() => {
  const base = reducer(initialState(), { type: "switchUser", employeeId: IDS.hr });
  state = { ...base, shifts: [day, { ...day, id: "S-2" }, { ...day, id: "S-3", start: "14:00", end: "22:00" }] };
});

it("checks earlier rows for duplicates, double bookings and rest without applying the preview", () => {
  const file = "\uFEFFEmployee ID,Shift ID\r\n" + [1, 1, 2, 3].map((n) => `"${IDS.employee}",s-${n}`).join("\r\n");
  const { rows } = previewAssignments(file, state, state.employees);
  expect(rows[0].error).toBe("");
  expect(rows[1].error).toMatch(/Duplicate/);
  expect(rows[2].error).toMatch(/already works/);
  expect(rows[3].warnings.join()).toMatch(/rest/);
  expect(day.people).toEqual([]);
  const next = reducer(state, { type: "assignShift", id: rows[0].id, employeeId: rows[0].employeeId });
  expect(previewAssignments(file, next, next.employees).rows[0].error).toMatch(/Already on/);
});

it("rejects invalid files, missing values and unknown IDs", () => {
  for (const text of [header, "shift_id,shift_id,employee_id", "foo,bar\n1,2", header + 'S-1,"oops']) {
    expect(previewAssignments(text, state, state.employees).error).toBeTruthy();
  }
  const { rows } = previewAssignments(header + `S-1,\nS-1,x\nS-999,${IDS.employee}\nS-1,x,y`, state, state.employees);
  expect(rows.map((r) => r.error)).toEqual([expect.stringMatching(/required/), expect.stringMatching(/Employee/), expect.stringMatching(/Shift/), expect.stringMatching(/Column/)]);
});

it("respects both employee and shift scope, including at dispatch", () => {
  const manager = reducer({ ...state, shifts: [day, { ...day, id: "S-2", site: "Kano plant" }] }, { type: "switchUser", employeeId: IDS.supervisor });
  const visible = manager.employees.filter((e) => e.id === IDS.employee);
  const { rows } = previewAssignments(header + `S-1,${IDS.hr}\nS-2,${IDS.employee}`, manager, visible);
  expect(rows.every((r) => r.error.includes("scope"))).toBe(true);
  for (const { id, employeeId } of rows) expect(reducer(manager, { type: "assignShift", id, employeeId }).shifts).toBe(manager.shifts);
  expect(reducer(manager, { type: "assignShift", id: day.id, employeeId: IDS.employee }).shifts[0].people).toHaveLength(1);
});

it("exports only supplied shifts, conceals hidden employees and templates each open place", () => {
  const shift: Shift = { ...day, people: [{ employeeId: IDS.employee, status: "Absent" }] };
  const csv = scheduleCsv([shift], []);
  expect(csv).not.toContain(IDS.employee);
  const [, ...rows] = parseCsv(csv);
  expect(rows.map((r) => r.at(-1))).toEqual(["Absent", "Open", "Open"]);
  expect(rows.every((r) => r[0] === shift.id && r[3] === day.name)).toBe(true);
  const template = parseCsv(scheduleCsv([shift], [], true));
  expect(template).toHaveLength(3);
  expect(template[1].slice(0, 2)).toEqual([day.id, ""]);
});
