import { IDS } from "../data/seed";
import type { Org } from "../core/people";

export type Role = string;
export const PERMISSION_GROUPS = {
  "Core HR": ["See employees", "Add and edit employees", "See private details", "See pay", "Issue letters", "Update reporting lines"],
  Requests: ["Request leave for an employee", "Mark people absent", "Propose transfers", "Propose pay changes", "Approve requests", "Approve pay as finance", "Approve pay as CEO", "Approve exits"],
  "Performance and shifts": ["Run the yearly review", "Set shifts"],
  Payroll: ["See company payroll", "Upload payroll inputs", "Approve payroll inputs", "Enter overtime and extras", "Prepare payroll", "Approve payroll as finance", "Approve payroll as CEO", "Download payment files", "Release final pay"],
  System: ["Change settings"],
} as const;
export type Permission = (typeof PERMISSION_GROUPS)[keyof typeof PERMISSION_GROUPS][number];
export const ALL_PERMISSIONS = Object.values(PERMISSION_GROUPS).flat() as Permission[];
export const SCOPES_OF_VIEW = ["Everyone", "Employees assigned to them", "Everyone below them", "Only themselves"] as const;
export type Sees = (typeof SCOPES_OF_VIEW)[number];
export interface RoleRules { about: string; sees: Sees; permissions: Permission[]; builtIn?: boolean }
export type RoleTable = Record<Role, RoleRules>;
export const STARTING_ROLES: RoleTable = {
  "HR manager": { builtIn: true, sees: "Everyone", about: "Runs HR and prepares payroll", permissions: ["See employees", "Add and edit employees", "See private details", "See pay", "Issue letters", "Update reporting lines", "Request leave for an employee", "Mark people absent", "Propose transfers", "Propose pay changes", "Approve requests", "Approve exits", "Run the yearly review", "Set shifts", "See company payroll", "Upload payroll inputs", "Approve payroll inputs", "Enter overtime and extras", "Prepare payroll", "Download payment files", "Change settings"] },
  "HR business partner": { builtIn: true, sees: "Employees assigned to them", about: "Looks after the employees assigned to them", permissions: ["See employees", "Add and edit employees", "See private details", "See pay", "Issue letters", "Update reporting lines", "Request leave for an employee", "Mark people absent", "Propose transfers", "Propose pay changes", "Approve requests"] },
  "Line manager": { builtIn: true, sees: "Everyone below them", about: "Given automatically to anyone with reportees", permissions: ["See employees", "Request leave for an employee", "Mark people absent", "Propose transfers", "Approve requests", "Set shifts"] },
  "Finance head": { builtIn: true, sees: "Everyone", about: "First payroll approver and payment controller", permissions: ["See employees", "See pay", "Approve requests", "Approve pay as finance", "See company payroll", "Enter overtime and extras", "Approve payroll as finance", "Download payment files", "Release final pay"] },
  CEO: { builtIn: true, sees: "Everyone", about: "Final payroll approver; sensitive bank fields remain masked", permissions: ["See employees", "See pay", "Approve requests", "Approve pay as CEO", "See company payroll", "Approve payroll as CEO"] },
  Employee: { builtIn: true, sees: "Only themselves", about: "Sees their own page, payslips and the org chart", permissions: [] },
};
/** Payroll preparation cannot be combined with either approval stage. */
export const breaksSeparation = (permissions: readonly Permission[]) => permissions.includes("Prepare payroll") && (permissions.includes("Approve payroll as finance") || permissions.includes("Approve payroll as CEO"));
export type AccountStatus = "Pending contact details" | "Provisioning" | "Invited" | "Active" | "Suspended";
export type InvitationChannel = "Email" | "SMS";
export interface User {
  userId: string;
  name: string;
  role: Role;
  employeeId: string;
  label: string;
  email: string;
  status: AccountStatus;
  invitationChannel?: InvitationChannel;
  personalEmailVerifiedAt?: string;
  workEmailVerifiedAt?: string;
  phoneVerifiedAt?: string;
  invitationSentAt?: string;
  invitationExpiresAt?: string;
  activatedAt?: string;
}
export const seesOf = (state: { user: User; roles: RoleTable }): Sees => state.roles[state.user.role]?.sees ?? "Only themselves";
export const may = (state: { user: User; roles: RoleTable }, permission: Permission) => state.roles[state.user.role]?.permissions.includes(permission) ?? false;
const user = (name: string, role: Role, employeeId: string, label = role): User => ({ userId: `user-${employeeId}`, name, role, employeeId, label, email: `${name.toLowerCase().replace(" ", ".")}@kolanut.example`, status: "Active" });
export const USERS: User[] = [
  user("Ronke Adebayo", "HR manager", IDS.hr), user("Sani Aliyu", "HR business partner", IDS.hrbp),
  user("Segun Ojo", "Line manager", IDS.supervisor, "First line manager"), user("Bola Eze", "Line manager", IDS.plant, "Second line manager"),
  user("Peace Nwosu", "Employee", IDS.employee, "Permanent employee"), user("Musa Bello", "Employee", IDS.casual, "Casual employee"),
  user("Ifeanyi Obi", "Finance head", IDS.finance), user("Halima Garba", "CEO", IDS.ceo),
];
export function userFor(employeeId: string, users: User[], org: Org): User | null {
  const known = users.find((candidate) => candidate.employeeId === employeeId);
  if (known) return known;
  const employee = org.get(employeeId);
  if (!employee || employee.status !== "Active") return null;
  return user(employee.name, employee.role === "HR business partner" ? employee.role : org.reports(employee.id).length ? "Line manager" : "Employee", employee.id, employee.role);
}
