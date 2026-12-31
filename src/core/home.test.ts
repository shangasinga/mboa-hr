import { describe, expect, it } from "vitest";
import { makeEmployees } from "../data/seed";
import { nextBirthday, recentHires, upcomingBirthdays } from "./home";

const employees = makeEmployees(30);

describe("Home people helpers", () => {
  it("finds the next birthday, including next year and leap-day handling", () => {
    expect(nextBirthday("1990-12-31", "2026-12-31")).toBe("2026-12-31");
    expect(nextBirthday("1990-12-30", "2026-12-31")).toBe("2027-12-30");
    expect(nextBirthday("1992-02-29", "2026-12-31")).toBe("2027-02-28");
    expect(nextBirthday("1992-02-29", "2028-01-01")).toBe("2028-02-29");
  });

  it("returns permitted upcoming birthdays and recent hires in useful order", () => {
    const people = [
      { ...employees[0], status: "Active" as const, birthDate: "1990-01-05", startDate: "2026-12-01" },
      { ...employees[1], status: "Active" as const, birthDate: "1990-01-01", startDate: "2026-12-20" },
      { ...employees[2], status: "Active" as const, birthDate: "1990-06-01", startDate: "2026-01-01" },
    ];
    expect(upcomingBirthdays(people, "2026-12-31").map((item) => item.employee.id)).toEqual([people[1].id, people[0].id]);
    expect(recentHires(people, "2026-12-31").map((employee) => employee.id)).toEqual([people[1].id, people[0].id]);
  });
});
