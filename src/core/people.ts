import type { Employee, Move } from "../data/types";

/** Who reports to whom, worked out once from every employee's managerId. */
export interface Org {
  get(id?: string): Employee | undefined;
  /** People who report directly to this person and still work here. */
  reports(id: string): Employee[];
  /** Everyone underneath this person, at any depth. */
  below(id: string): Set<string>;
  /** The managers above this person, nearest first. */
  chain(id: string): Employee[];
}

export function buildOrg(employees: Employee[]): Org {
  const byId = new Map(employees.map((e) => [e.id, e]));
  const direct = new Map<string, Employee[]>();
  for (const e of employees) {
    if (!e.managerId || e.status !== "Active") continue;
    const list = direct.get(e.managerId);
    if (list) list.push(e);
    else direct.set(e.managerId, [e]);
  }
  const reports = (id: string) => direct.get(id) ?? [];
  return {
    get: (id) => (id ? byId.get(id) : undefined),
    reports,
    below(id) {
      const seen = new Set<string>();
      const next = [...reports(id)];
      for (let e = next.pop(); e; e = next.pop()) if (!seen.has(e.id)) { seen.add(e.id); next.push(...reports(e.id)); }
      return seen;
    },
    chain(id) {
      const up: Employee[] = [];
      for (let e = byId.get(byId.get(id)?.managerId ?? ""); e && !up.includes(e); e = byId.get(e.managerId ?? "")) up.push(e);
      return up;
    },
  };
}

export interface Level { number: number; name: string; why: string }

/** The level is the person's place in the org tree, counted from the top. There is nothing to keep up to date by hand. */
export function levelOf(e: Employee, org: Org): Level {
  const above = org.chain(e.id);
  const number = above.length + 1;
  if (!above.length) return { number, name: "Level 1", why: "Top of the org tree" };
  return { number, name: `Level ${number}`, why: `${above.length} ${above.length === 1 ? "step" : "steps"} below ${above.at(-1)!.name}` };
}

/** True if this manager is the employee, or works somewhere underneath them. */
export const makesLoop = (org: Org, employeeId: string, managerId: string) => managerId === employeeId || org.below(employeeId).has(managerId);

/** People who can lead someone in this department: its managers, then the plant manager. */
export function managersFor(employees: Employee[], org: Org, site: string, department: string, plantId: string): Employee[] {
  const here = employees.filter((e) => e.status === "Active" && e.site === site && e.department === department && org.reports(e.id).length > 0);
  const plant = org.get(plantId);
  return plant && !here.includes(plant) ? [...here, plant] : here;
}

/** When a manager leaves or moves, their reportees go to the next manager up, so nobody is left without one. */
export function passOnReportees(employees: Employee[], managerId: string): Employee[] {
  const up = employees.find((e) => e.id === managerId)?.managerId;
  return employees.map((e) => (e.managerId === managerId && e.status === "Active" ? { ...e, managerId: up } : e));
}

export function applyMove(e: Employee, move: Move, hrbpId: string): Employee {
  return { ...e, department: move.department, site: move.site, role: move.role, managerId: move.managerId, hrbpId, nextMove: undefined };
}
