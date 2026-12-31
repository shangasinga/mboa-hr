import type { Employee } from "../data/types";
import { MAX_INPUT_ROWS, parseCsv, toCsv } from "../payroll/inputs";
import { canManageShift, shiftContext } from "../state/more-actions";
import type { AppState } from "../state/store";
import { checkAssignment, describe, shortBy, type Shift } from "./shifts";

const columns = ["shift_id", "employee_id", "date", "shift", "start", "end", "site", "department"];

/** The template is the open portion of the schedule. Only the two IDs are imported. */
export function scheduleCsv(shifts: Shift[], visible: Employee[], template = false) {
  const names = new Map(visible.map((e) => [e.id, e.name]));
  const rows = [template ? columns : [...columns, "employee", "status"]];
  for (const s of [...shifts].sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start))) {
    const details = [s.date, s.name, s.start, s.end, s.site, s.department].map((v) => v.trim().replace(/\r/g, " "));
    if (!template) for (const p of s.people) {
      const name = names.get(p.employeeId);
      rows.push([s.id, name ? p.employeeId : "", ...details, name?.trim().replace(/\r/g, " ") ?? "Hidden", p.coverFor ? "Cover" : p.status]);
    }
    const open = shortBy(s);
    for (let i = 0; i < open; i++) rows.push([s.id, "", ...details, ...(template ? [] : ["", "Open"])]);
  }
  return toCsv(rows);
}

interface AssignmentRow {
  line: number;
  id: string;
  employeeId: string;
  shift?: string;
  name?: string;
  error: string;
  warnings: string[];
}

export function previewAssignments(text: string, state: AppState, visible: Employee[]): { error?: string; rows: AssignmentRow[] } {
  const fail = (error: string) => ({ error, rows: [] });
  if ((text.match(/"/g)?.length ?? 0) % 2) return fail("Close the unmatched quote in the CSV.");
  const [head = [], ...data] = parseCsv(text);
  const keys = head.map((h) => h.toLowerCase().replace(/[_ ]/g, ""));
  const shiftCol = keys.indexOf("shiftid"), personCol = keys.indexOf("employeeid");
  if ([shiftCol, personCol].some((i) => i < 0 || keys.lastIndexOf(keys[i]) !== i)) return fail("Include one shift_id and one employee_id column.");
  if (!data.length || data.length > MAX_INPUT_ROWS) return fail(`Include 1 to ${MAX_INPUT_ROWS} assignment rows.`);

  const shifts = new Map(state.shifts.filter((s) => canManageShift(state, s)).map((s) => [s.id, s]));
  const people = new Map(visible.map((e) => [e.id, e]));
  const seen = new Set<string>();
  const context = shiftContext(state);
  const rows = data.map((cells, i): AssignmentRow => {
    const id = cells[shiftCol]?.toUpperCase() ?? "", employeeId = cells[personCol]?.toUpperCase() ?? "";
    const shift = shifts.get(id), employee = people.get(employeeId);
    const row: AssignmentRow = { line: i + 2, id, employeeId, shift: shift && describe(shift), name: employee?.name, error: "", warnings: [] };
    const pair = `${id}:${employeeId}`;
    if (cells.length !== head.length) row.error = "Column count differs from the header.";
    else if (!id || !employeeId) row.error = "Both IDs are required.";
    else if (!shift) row.error = "Shift not found or outside your scope.";
    else if (!employee) row.error = "Employee not found or outside your scope.";
    else if (seen.has(pair)) row.error = "Duplicate assignment in this file.";
    else if (shift.people.some((p) => p.employeeId === employeeId)) row.error = "Already on this shift.";
    else {
      seen.add(pair);
      const check = checkAssignment(context, shift, employee);
      row.error = check.stops.join("; ");
      row.warnings = check.warns;
      // This index belongs to the preview. Later rows must see earlier bookings.
      if (!row.error) context.index.set(employeeId, [...(context.index.get(employeeId) ?? []), shift]);
    }
    return row;
  });
  return { rows };
}
