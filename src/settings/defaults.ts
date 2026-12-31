import type { Employee } from "../data/types";
import type { Org } from "../core/people";
import { STARTING_HOLIDAYS, type Holiday } from "../leave/policy";

export const MODULES = { shifts: "Shifts", performance: "Yearly performance", compensation: "Compensation", payroll: "Monthly inputs and payroll" } as const;
export type ModuleId = keyof typeof MODULES;

export interface Group { id: string; name: string; about: string; site: string; department: string; contract: string; managersOnly: boolean }
export const inGroup = (g: Group, e: Employee, org: Org) => e.status === "Active" && (!g.site || e.site === g.site) && (!g.department || e.department === g.department) && (!g.contract || e.type === g.contract) && (!g.managersOnly || org.reports(e.id).length > 0);

export interface Webhook { id: string; url: string; events: string[]; on: boolean }
export interface ServiceAccount { id: string; name: string; owner: string; scopes: string[]; expires: string; on: boolean }
export interface Notice { key: string; what: string; who: string; app: boolean; email: boolean }

export interface Settings {
  company: { name: string; legalName: string; country: string; address: string; hrEmail: string };
  system: { language: string; timeZone: string; dateFormat: string; currency: string; workWeek: string };
  modules: Record<ModuleId, boolean>;
  security: { twoStep: string[]; idleMinutes: number; minPassword: number; google: boolean; sso: boolean; allowedIps: string };
  retention: { employeeYears: number; attendanceYears: number; auditYears: number };
  sla: { reminderDays: number; hrDays: number; uptime: string; restorePoint: string; restoreTime: string };
  notices: Notice[];
  groups: Group[];
  webhooks: Webhook[];
  services: ServiceAccount[];
  wanted: string[];
  holidays: Holiday[];
}

export const STARTING_SETTINGS: Settings = {
  company: { name: "Kolanut Mills Ltd", legalName: "Kolanut Mills Limited", country: "Nigeria", address: "Agbara, Ogun State", hrEmail: "hr@kolanut.example" },
  system: { language: "English", timeZone: "Africa/Lagos", dateFormat: "31 Dec 2026", currency: "Nigerian naira (₦)", workWeek: "Monday to Saturday" },
  modules: { shifts: true, performance: true, compensation: true, payroll: true },
  security: { twoStep: ["HR manager", "Finance head", "CEO"], idleMinutes: 30, minPassword: 12, google: true, sso: false, allowedIps: "" },
  retention: { employeeYears: 6, attendanceYears: 6, auditYears: 6 },
  sla: { reminderDays: 2, hrDays: 3, uptime: "99.5% a month", restorePoint: "At most 24 hours of data lost", restoreTime: "Running again within 8 hours" },
  notices: [
    { key: "leave-asked", what: "Leave is requested", who: "The manager who must decide", app: true, email: true }, { key: "leave-decided", what: "Leave is approved or rejected", who: "The employee", app: true, email: true },
    { key: "transfer-asked", what: "A transfer needs approval", who: "Current manager, then new manager", app: true, email: true }, { key: "transfer-ready", what: "A transfer is approved by both managers", who: "HR business partner", app: true, email: true },
    { key: "letter", what: "A letter is sent", who: "The employee", app: true, email: true }, { key: "review", what: "A review is due", who: "Employee or line manager", app: true, email: false }, { key: "payroll", what: "Payroll needs approval", who: "Finance head and CEO", app: true, email: true },
  ],
  groups: [
    { id: "g1", name: "All managers", about: "Management updates", site: "", department: "", contract: "", managersOnly: true },
    { id: "g2", name: "Agbara casuals", about: "Site notices for casual staff", site: "Agbara plant", department: "", contract: "Casual", managersOnly: false },
    { id: "g3", name: "Warehouse", about: "Safety training list", site: "", department: "Warehouse", contract: "", managersOnly: false },
  ],
  webhooks: [{ id: "w1", url: "https://hooks.example.com/hr-events", events: ["employee.created", "employee.exited"], on: true }],
  services: [{ id: "s1", name: "Monthly payroll input sync", owner: "Ronke Adebayo", scopes: ["payroll_inputs:write", "employees:read"], expires: "2027-06-30", on: true }],
  wanted: ["monthly-inputs", "zapier"],
  holidays: STARTING_HOLIDAYS,
};

export interface Integration { id: string; name: string; kind: string; does: string; how: string; phase: "First" | "Next" | "Later" }
/** Nothing here is connected yet. "How" says which part of our own system each one needs. */
export const INTEGRATIONS: Integration[] = [
  { id: "monthly-inputs", name: "Monthly payroll summary", kind: "Payroll inputs", does: "Bring in monthly exceptions without uploading a CSV", how: "REST API", phase: "First" },
  { id: "zapier", name: "Zapier", kind: "Automation", does: "Connect to other apps without writing code", how: "Webhooks and REST API", phase: "First" },
  { id: "make", name: "Make", kind: "Automation", does: "Build longer automations with conditions", how: "Webhooks and REST API", phase: "Later" },
  { id: "google", name: "Google Workspace", kind: "Sign-in", does: "Sign in with a company Google account", how: "OpenID Connect", phase: "First" },
  { id: "entra", name: "Microsoft Entra ID", kind: "Sign-in", does: "Sign in and create users from Microsoft 365", how: "OpenID Connect and SCIM", phase: "Next" },
  { id: "teams", name: "Microsoft Teams", kind: "Messages", does: "Tell managers when a request is waiting", how: "Webhooks", phase: "Next" },
  { id: "slack", name: "Slack", kind: "Messages", does: "Tell managers when a request is waiting", how: "Webhooks", phase: "Next" },
  { id: "whatsapp", name: "WhatsApp Business", kind: "Messages", does: "Reach floor workers who don't use email", how: "REST API", phase: "Next" },
  { id: "bank", name: "Bank payment files", kind: "Payroll", does: "Send salary files in each bank's layout", how: "File export", phase: "First" },
  { id: "pencom", name: "Pension contribution files", kind: "Payroll", does: "Send the monthly pension schedule", how: "File export", phase: "First" },
  { id: "sage", name: "Sage", kind: "Accounting", does: "Post payroll totals to the accounts", how: "File export, then REST API", phase: "Next" },
  { id: "quickbooks", name: "QuickBooks", kind: "Accounting", does: "Post payroll totals to the accounts", how: "REST API", phase: "Later" },
  { id: "powerbi", name: "Power BI", kind: "Reports", does: "Build your own HR reports", how: "REST API", phase: "Later" },
];

/** Proposed targets, not promises. Agree on them with each customer before signing. */
export const SUPPORT_LEVELS = [
  { level: "Urgent", means: "Nobody can work, or payroll is blocked", reply: "1 hour", fixed: "8 hours" }, { level: "High", means: "An important part doesn't work", reply: "4 hours", fixed: "2 working days" },
  { level: "Normal", means: "A small problem with a way around it", reply: "1 working day", fixed: "10 working days" }, { level: "Question", means: "Help or a suggestion", reply: "2 working days", fixed: "Agreed with you" },
];
