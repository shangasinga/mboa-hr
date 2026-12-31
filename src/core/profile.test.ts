import { describe, expect, it } from "vitest";
import { makeEmployees } from "../data/seed";
import { buildOrg } from "./people";
import { accumulatedService, currentPositionStart, durationBetween, formatDuration, nextWorkAnniversary, notProvided, reportCounts, tenure, timeInCurrentPosition, workAnniversary } from "./profile";

const employees = makeEmployees(40);

describe("profile service helpers", () => {
  it("calculates calendar durations, including leap dates and invalid ranges", () => {
    expect(durationBetween("2024-01-01", "2026-03-01")).toEqual({ years: 2, months: 2, days: 0, totalDays: 790 });
    expect(durationBetween("2024-01-31", "2024-03-01")).toEqual({ years: 0, months: 1, days: 1, totalDays: 30 });
    expect(durationBetween("2026-01-01", "2025-01-01").totalDays).toBe(0);
    expect(durationBetween("not-a-date", "2026-01-01").totalDays).toBe(0);
    expect(formatDuration({ years: 1, months: 2, days: 1, totalDays: 427 })).toBe("1 year, 2 months, 1 day");
  });

  it("separates the current employment episode from accumulated service", () => {
    const employee = { ...employees[0], startDate: "2026-01-01", serviceDate: "2020-01-01", exitDate: undefined, employmentHistory: [{ startDate: "2020-01-01", exitDate: "2021-01-01", reason: "Resignation" }] };
    expect(tenure(employee, "2026-01-01").totalDays).toBe(0);
    expect(accumulatedService(employee, "2026-01-01")).toEqual({ years: 1, months: 0, days: 0, totalDays: 366 });
    expect(accumulatedService(employee, "2026-07-01").totalDays).toBe(366 + 181);
  });

  it("uses the latest effective non-exit work entry for the current position", () => {
    const employee = { ...employees[0], startDate: "2020-01-01", exitDate: undefined, workHistory: [
      { ...employees[0].workHistory![0], effectiveDate: "2020-01-01", changeType: "Joined" as const },
      { ...employees[0].workHistory![0], effectiveDate: "2025-06-01", changeType: "Transfer" as const },
      { ...employees[0].workHistory![0], effectiveDate: "2027-01-01", changeType: "Transfer" as const },
      { ...employees[0].workHistory![0], effectiveDate: "2026-02-01", changeType: "Exit" as const },
    ] };
    expect(currentPositionStart(employee, "2026-01-01")).toBe("2025-06-01");
    expect(timeInCurrentPosition(employee, "2026-01-01")).toEqual({ years: 0, months: 7, days: 0, totalDays: 214 });
  });

  it("finds the next work anniversary and clamps 29 February in non-leap years", () => {
    const employee = { ...employees[0], serviceDate: "2020-02-29" };
    expect(workAnniversary(employee, 2026)).toBe("2026-02-28");
    expect(nextWorkAnniversary(employee, "2026-02-28")).toBe("2026-02-28");
    expect(nextWorkAnniversary(employee, "2026-03-01")).toBe("2027-02-28");
    expect(nextWorkAnniversary(employee, "2027-03-01")).toBe("2028-02-29");
  });

  it("distinguishes direct and indirect active reports", () => {
    const [top, first, second, indirect] = employees.slice(0, 4).map((employee) => ({ ...employee, status: "Active" as const, managerId: undefined as string | undefined }));
    first.managerId = top.id;
    second.managerId = top.id;
    indirect.managerId = first.id;
    const counts = reportCounts(buildOrg([top, first, second, indirect]), top.id);
    expect(counts).toEqual({ direct: 2, indirect: 1, total: 3 });
  });

  it("formats absent optional values without hiding zero", () => {
    expect(notProvided("")).toBe("Not provided");
    expect(notProvided(undefined)).toBe("Not provided");
    expect(notProvided(0)).toBe("0");
  });
});

describe("seeded profile metadata", () => {
  it("populates deterministic profile, work and salary histories for every employee", () => {
    const repeated = makeEmployees(40);
    employees.forEach((employee, index) => {
      expect(employee.profile?.name?.firstName).toBeTruthy();
      expect(employee.profile?.contacts?.work?.email).toBeTruthy();
      expect(employee.profile?.employment?.ftePercent).toBeGreaterThan(0);
      expect(employee.workHistory?.length).toBeGreaterThan(0);
      expect(employee.salaryHistory?.length).toBeGreaterThan(0);
      expect(employee.profile).toEqual(repeated[index].profile);
      expect(employee.workHistory).toEqual(repeated[index].workHistory);
      expect(employee.salaryHistory).toEqual(repeated[index].salaryHistory);
    });
  });
});
