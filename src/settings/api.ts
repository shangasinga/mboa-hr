/** Draft REST contract shared by Settings and the generated OpenAPI file. */
export type Method = "GET" | "POST" | "PATCH" | "DELETE";
export interface Endpoint { method: Method; path: string; does: string; scope: string }
export const API_BASE = "https://api.example.com/v1";
const group = (scope: string, rows: [Method, string, string, ("read" | "write")?][]): Endpoint[] => rows.map(([method, path, does, kind]) => ({ method, path, does, scope: `${scope}:${kind ?? (method === "GET" ? "read" : "write")}` }));

export const API: Record<string, Endpoint[]> = {
  Employees: group("employees", [
    ["GET", "/employees", "List employees, filtered by legal entity, site, department and status"], ["POST", "/employees", "Add an employee with salary components and automatically provision an invited staff account"],
    ["GET", "/employees/{id}", "Get one employee"], ["PATCH", "/employees/{id}", "Change authorised fields using If-Match"],
    ["POST", "/employees/imports", "Validate and import employees"], ["POST", "/employees/{id}/exit", "Record exit and final dues"], ["POST", "/employees/{id}/rehire", "Start a new employment episode"],
    ["GET", "/employees/{id}/payslips", "List only captured payslips visible to the caller"],
  ]),
  Accounts: group("accounts", [
    ["GET", "/staff-accounts", "List staff accounts and invitation status for authorised HR administrators"],
    ["POST", "/staff-accounts/{id}/invitations", "Send a single-use expiring invitation by verified personal email or SMS fallback"],
    ["POST", "/staff-accounts/{id}/activate", "Activate a verified staff account without creating a duplicate identity"],
    ["POST", "/staff-accounts/{id}/suspend", "Suspend access and revoke active sessions"],
    ["POST", "/staff-accounts/{id}/work-email", "Assign and verify an IT-provided work email while preserving user identity and role"],
  ]),
  "Org tree": group("org", [["GET", "/org/tree", "Get the tree from the top or one person"], ["GET", "/employees/{id}/reportees", "List direct reportees"], ["GET", "/employees/{id}/managers", "List managers up to the CEO"]]),
  Transfers: group("transfers", [["POST", "/transfers", "Propose a transfer"], ["POST", "/transfers/{id}/update-reporting-line", "Complete the approved move"]]),
  Leave: group("leave", [["GET", "/employees/{id}/leave-balances", "Get balances at a stated date"], ["GET", "/leave-requests", "List requests"], ["POST", "/leave-requests", "Request full or half-day leave"], ["GET", "/leave-policies", "List effective-dated policies"]]),
  Approvals: group("approvals", [["GET", "/approvals", "List requests waiting for the signed-in user"], ["POST", "/approvals/{id}/approve", "Approve one step"], ["POST", "/approvals/{id}/reject", "Reject with a reason"]]),
  Letters: group("letters", [["GET", "/employees/{id}/letters", "List authorised letters"], ["POST", "/employees/{id}/letters", "Send a letter"], ["POST", "/letters/{id}/opened", "Record that the employee opened it"]]),
  Performance: group("performance", [["GET", "/review-cycles", "List review cycles"], ["GET", "/review-cycles/{id}/reviews", "List reviews"], ["PATCH", "/reviews/{id}", "Save scores using If-Match"]]),
  Compensation: group("compensation", [["GET", "/employees/{id}/salary", "Get salary components and statutory bases"], ["POST", "/salary-changes", "Propose a component-level change"]]),
  "Payroll inputs": group("payroll_inputs", [
    ["POST", "/payroll-periods/{period}/input-imports", "Upload monthly employee exceptions"], ["GET", "/payroll-periods/{period}/input-imports/{id}/errors", "List rows requiring decisions"],
    ["POST", "/payroll-periods/{period}/input-imports/{id}/approve", "Approve validated monthly exceptions"], ["POST", "/payroll-periods/{period}/confirm", "Confirm the complete monthly input set"],
  ]),
  Payroll: group("payroll", [
    ["POST", "/payroll-runs", "Start a payroll period/version"], ["POST", "/payroll-runs/{id}/calculate", "Calculate from an immutable input snapshot"],
    ["POST", "/payroll-runs/{id}/finance-approve", "Record Finance approval before CEO"], ["POST", "/payroll-runs/{id}/ceo-approve", "Record final CEO approval"], ["POST", "/payroll-runs/{id}/lock", "Lock a fully approved run"],
    ["POST", "/payroll-runs/{id}/corrections", "Create a superseding version before payment"], ["POST", "/payroll-runs/{id}/supplementary-runs", "Create an off-cycle run after payment"],
    ["GET", "/payroll-runs/{id}/exports/{type}", "Get a statutory snapshot file"], ["POST", "/payroll-runs/{id}/payment-batches", "Create a bank-payment batch"],
    ["POST", "/payment-batches/{id}/cancel", "Cancel an unprocessed bank batch"], ["POST", "/payment-batches/{id}/status", "Record sent, paid or failed reconciliation"],
  ]),
  Feedback: group("feedback", [["POST", "/pilot-feedback", "Submit screen, role, app-version and reviewer feedback"]]),
  Webhooks: group("webhooks", [["GET", "/webhooks", "List addresses"], ["POST", "/webhooks", "Add an address"], ["DELETE", "/webhooks/{id}", "Remove an address"], ["GET", "/webhooks/{id}/deliveries", "List delivery outcomes"]]),
  "Audit log": group("audit", [["GET", "/audit-events", "List append-only structured events within the caller's legal entity"]]),
};
export const SCOPES = [...new Set(Object.values(API).flat().map((endpoint) => endpoint.scope))].sort();
export const EVENTS: Record<string, string> = {
  "employee.created": "Employee added", "employee.updated": "Employee changed", "employee.exited": "Exit recorded", "employee.rehired": "New employment episode started", "reporting_line.updated": "Transfer completed",
  "account.invited": "Single-use staff invitation issued", "account.activated": "Staff account activated", "account.suspended": "Staff account suspended", "account.work_email_verified": "IT-provided work email verified without changing user identity",
  "leave.requested": "Leave requested", "leave.approved": "Leave approved", "leave.rejected": "Leave rejected", "letter.sent": "Letter sent", "letter.opened": "Letter opened",
  "salary_change.approved": "Salary change approved", "review_cycle.closed": "Review cycle closed", "payroll_inputs.confirmed": "Monthly inputs confirmed", "payroll.finance_approved": "Finance approved payroll", "payroll.ceo_approved": "CEO approved payroll", "payroll.locked": "Payroll locked", "payment_batch.exported": "Payment batch created", "payment_batch.status_changed": "Payment reconciliation changed",
};
export const samplePayload = (event: string) => JSON.stringify({ id: "evt_sample_001", event, created_at: "2026-12-31T09:15:00Z", company_id: "kolanut-mills", data: { id: event.startsWith("payroll") ? "run-2026-12-v1" : "KM-00002" } }, null, 2);

export function openApi() {
  const paths: Record<string, Record<string, unknown>> = {};
  for (const [tag, rows] of Object.entries(API)) for (const endpoint of rows) {
    const names = [...endpoint.path.matchAll(/\{(\w+)\}/g)].map((match) => match[1]);
    (paths[endpoint.path] ??= {})[endpoint.method.toLowerCase()] = {
      tags: [tag], summary: endpoint.does, operationId: `${endpoint.method.toLowerCase()}${endpoint.path.replace(/\{(\w+)\}/g, "by-$1").split(/[/-]/).filter(Boolean).map((word) => word[0].toUpperCase() + word.slice(1)).join("")}`,
      security: [{ oauth: [endpoint.scope] }],
      parameters: [
        ...names.map((name) => ({ name, in: "path", required: true, schema: { type: "string" } })),
        ...(endpoint.method === "POST" ? [{ name: "Idempotency-Key", in: "header", required: true, description: "Tenant-scoped key and request fingerprint; replay returns the original result", schema: { type: "string" } }] : []),
        ...(endpoint.method === "PATCH" ? [{ name: "If-Match", in: "header", required: true, description: "Resource revision; stale updates fail with 409", schema: { type: "string" } }] : []),
      ],
      responses: { [endpoint.method === "POST" ? "201" : endpoint.method === "DELETE" ? "204" : "200"]: { description: "Success" }, "401": { description: "Not signed in" }, "403": { description: "Scope, entity or object access denied" }, "409": { description: "Version, state-transition or idempotency conflict" }, "422": { description: "Validation failed" } },
    };
  }
  const scopes = Object.fromEntries(SCOPES.map((scope) => [scope, `${scope.endsWith("read") ? "Read" : "Change"} ${scope.split(":")[0]}`]));
  return { openapi: "3.1.0", info: { title: "mboaHR API", version: "0.3.0", description: "FastAPI authoritative contract for the mboaHR application and developer portal. Legal entity comes from the authenticated principal, never a client-supplied company ID. Cloud SQL transactions are authoritative. AI integrations use scoped APIs and field-level permissions; direct database access and unrestricted employee-data exports are forbidden. Request/response schemas follow the database design." }, servers: [{ url: API_BASE }], paths, components: { securitySchemes: { oauth: { type: "oauth2", flows: { clientCredentials: { tokenUrl: `${API_BASE}/oauth/token`, scopes } } } } } };
}
