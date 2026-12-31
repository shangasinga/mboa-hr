import { type ReactNode } from "react";
import { Page, go } from "../../ui/kit";
import { Groups, Roles, ServiceAccounts, Users } from "./access";
import { ApprovalRules, AuditLog, CompanyProfile, Modules, Notifications, Privacy, Rates, Region, Security, ServiceLevels } from "./company";
import { Apps, RestApi, Webhooks } from "./integrations";

const SECTIONS: Record<string, [id: string, name: string, view: ReactNode][]> = {
  "People and access": [["users", "Users", <Users />], ["groups", "Groups", <Groups />], ["roles", "Roles and permissions", <Roles />], ["services", "Service accounts", <ServiceAccounts />], ["security", "Sign-in and security", <Security />]],
  Integrations: [["apps", "Apps", <Apps />], ["webhooks", "Webhooks", <Webhooks />], ["api", "REST API", <RestApi />]],
  "HR rules": [["approvals", "Approval rules", <ApprovalRules />], ["rates", "Tax, pay and monthly inputs", <Rates />]],
  System: [["company", "Company and sites", <CompanyProfile />], ["region", "Language and region", <Region />], ["modules", "Modules", <Modules />], ["notifications", "Notifications", <Notifications />], ["sla", "Service levels (SLA)", <ServiceLevels />]],
  Records: [["audit", "Audit log", <AuditLog />], ["privacy", "Data and privacy", <Privacy />]],
};
const ALL = Object.values(SECTIONS).flat();

export function Settings({ section }: { section?: string }) {
  const [id, name, view] = ALL.find(([x]) => x === section) ?? ALL[0];
  return (
    <Page title="Settings">
      <div className="settings">
        <nav aria-label="Settings">{Object.entries(SECTIONS).map(([group, items]) => <div key={group}><h2>{group}</h2>{items.map(([x, label]) => <a key={x} href={`#settings-${x}`} aria-current={x === id ? "page" : undefined}>{label}</a>)}</div>)}</nav>
        <div className="field settings-pick"><label htmlFor="settings-section">Section</label><select id="settings-section" value={id} onChange={(e) => go(`settings-${e.target.value}`)}>{Object.entries(SECTIONS).map(([group, items]) => <optgroup key={group} label={group}>{items.map(([x, label]) => <option key={x} value={x}>{label}</option>)}</optgroup>)}</select></div>
        <div className="settings-in" key={id}><h2 className="big-h">{name}</h2>{view}</div>
      </div>
    </Page>
  );
}
