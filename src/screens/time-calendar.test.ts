import { describe, expect, it } from "vitest";
import { addMonths } from "../data/dates";
import type { Approval } from "../state/approvals";
import { CALENDAR_FIRST_MONTH, CALENDAR_LAST_MONTH, WEEKDAYS, approvedLeave, buildMonthGrid, leaveInMonth, leaveOnDate } from "./time-calendar";

let nextId = 1;
function leave(status: Approval["status"], employeeId = "E1", from = "2026-12-30", to = "2027-01-02", half?: "Morning" | "Afternoon"): Approval {
  return {
    id: `A-${nextId++}`,
    createdBy: employeeId,
    status,
    steps: [{ role: "Line manager" }],
    body: { kind: "leave", request: { employeeId, policy: "annual", from, to, days: half ? 0.5 : 4, hasDocument: true, half } },
  };
}

describe("month grid", () => {
  it("builds December 2026 with Monday-first blanks and the sample current day", () => {
    const grid = buildMonthGrid("2026-12");
    expect(WEEKDAYS).toEqual(["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]);
    expect(grid).toHaveLength(35);
    expect(grid[0]).toBeNull();
    expect(grid[1]).toEqual({ date: "2026-12-01", day: 1, isToday: false });
    expect(grid[31]).toEqual({ date: "2026-12-31", day: 31, isToday: true });
    expect(grid.slice(32)).toEqual([null, null, null]);
  });

  it("handles a four-week month and month navigation across year boundaries", () => {
    const grid = buildMonthGrid("2027-02");
    expect(grid).toHaveLength(28);
    expect(grid[0]?.date).toBe("2027-02-01");
    expect(grid[27]?.date).toBe("2027-02-28");
    expect(addMonths("2026-12", 1)).toBe("2027-01");
    expect(addMonths("2027-01", -1)).toBe("2026-12");
    expect(addMonths(CALENDAR_FIRST_MONTH, -1)).toBe("2025-12");
    expect(addMonths(CALENDAR_LAST_MONTH, 1)).toBe("2028-01");
  });
});

describe("calendar leave", () => {
  it("keeps approved and previously recorded leave, but excludes other statuses and hidden employees", () => {
    const approvals = [
      leave("Approved", "E1"),
      leave("Waiting", "E1"),
      leave("Rejected", "E1"),
      leave("Withdrawn", "E1"),
      leave("Approved", "E2"),
    ];
    const rows = approvedLeave(approvals, {
      E1: [{ policy: "sick", from: "2026-12-07", days: 1 }],
      E2: [{ policy: "annual", from: "2026-11-02", days: 1 }],
    }, new Set(["E1"]));
    expect(rows.map((row) => row.id)).toEqual([approvals[0].id, "E1-0"]);
    expect(rows.every((row) => row.employeeId === "E1")).toBe(true);
  });

  it("places leave on every covered day and in both months of a cross-month request", () => {
    const rows = approvedLeave([leave("Approved")], {});
    const id = rows[0].id;
    expect(leaveOnDate(rows, "2026-12-29")).toEqual([]);
    expect(leaveOnDate(rows, "2026-12-30").map((row) => row.id)).toEqual([id]);
    expect(leaveOnDate(rows, "2026-12-31").map((row) => row.id)).toEqual([id]);
    expect(leaveOnDate(rows, "2027-01-01").map((row) => row.id)).toEqual([id]);
    expect(leaveOnDate(rows, "2027-01-03")).toEqual([]);
    expect(leaveInMonth(rows, "2026-12").map((row) => row.id)).toEqual([id]);
    expect(leaveInMonth(rows, "2027-01").map((row) => row.id)).toEqual([id]);
    expect(leaveInMonth(rows, "2026-11")).toEqual([]);
  });

  it("retains half-day details and can filter an existing result by visible employees", () => {
    const rows = approvedLeave([
      leave("Approved", "E1", "2027-01-05", "2027-01-05", "Morning"),
      leave("Approved", "E2", "2027-01-05", "2027-01-05"),
    ], {});
    const visible = leaveOnDate(rows, "2027-01-05", new Set(["E1"]));
    expect(visible).toHaveLength(1);
    expect(visible[0]).toMatchObject({ employeeId: "E1", half: "Morning", days: 0.5 });
  });
});
