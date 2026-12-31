import { useState } from "react";
import { showDate, TODAY } from "../../data/dates";
import { DEPARTMENTS, SITES } from "../../data/seed";
import type { Employee } from "../../data/types";
import { SCOPES } from "../../settings/api";
import { inGroup, type Group } from "../../settings/defaults";
import { accountInvitation, createDefaultEmployeeUser, employeeAccountContacts } from "../../state/accounts";
import { PERMISSION_GROUPS, SCOPES_OF_VIEW, breaksSeparation, type Permission, type RoleRules, type Sees, type User } from "../../state/permissions";
import { canChangeSettings, useStore } from "../../state/store";
import { Badge, DataTable, Drawer, Field, Notice, count, plural, useToast } from "../../ui/kit";
import { Later, PickEmployee, Tick, formOf, useSave } from "./parts";

export function Users() {
  const { state, dispatch, org } = useStore();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [who, setWho] = useState<Employee>();
  const [role, setRole] = useState("HR business partner");
  const [workFor, setWorkFor] = useState<string>();
  const [contactFor, setContactFor] = useState<string>();
  const active = state.employees.filter((e) => e.status === "Active");
  const special = new Set(state.users.map((u) => u.employeeId));
  const managers = active.filter((e) => !special.has(e.id) && org.reports(e.id).length).length;
  const employeeFor = (user: User) => state.employees.find((employee) => employee.id === user.employeeId);
  const workUser = state.users.find((user) => user.userId === workFor);
  const workEmployee = workUser && employeeFor(workUser);
  const contactUser = state.users.find((user) => user.userId === contactFor);
  const contactEmployee = contactUser && employeeFor(contactUser);
  const save = (users: User[], what: string) => {
    if (!canChangeSettings(users, state.roles)) return toast("Not saved. At least one active user must be able to change settings.");
    dispatch({ type: "saveUsers", users, what });
    toast("Saved");
  };
  const set = (u: User, change: Partial<User>, what: string) => save(state.users.map((x) => (x.userId === u.userId ? { ...u, ...change } : x)), what);
  const verify = (u: User, contact: "personalEmail" | "phone") => {
    dispatch({ type: "verifyAccountContact", userId: u.userId, contact });
    toast("Contact verification simulated");
  };
  return (
    <>
      <p>Every new employee gets one linked account. People without a chosen role still get org-chart access: {count(managers)} line managers and {count(Math.max(0, active.length - special.size - managers))} employees.</p>
      <Notice>Invitations, activations and contact verification are simulated. No email, SMS, password or Firebase user is created.</Notice>
      <div className="actions"><button onClick={() => setOpen(true)}>Give someone a role</button></div>
      <DataTable rows={state.users} keyOf={(u) => u.userId} empty="No users." columns={[
        { head: "Person", cell: (u) => <a href={`#employee-${u.employeeId}`}><b>{u.name}</b><small>{u.email || "No email assigned"}</small><small>{u.userId}</small></a> },
        { head: "Role", cell: (u) => <select id={`role-${u.userId}`} aria-label={`Role of ${u.name}`} disabled={u.employeeId === state.user.employeeId} value={u.role} onChange={(e) => set(u, { role: e.target.value, label: e.target.value }, `Changed the role of ${u.name} to ${e.target.value}`)}>{Object.keys(state.roles).map((r) => <option key={r}>{r}</option>)}</select> },
        { head: "Sees", cell: (u) => state.roles[u.role]?.sees },
        { head: "Account", cell: (u) => {
          const employee = employeeFor(u);
          const invitation = employee && accountInvitation(employee);
          return <><Badge tone={u.status === "Active" ? "good" : u.status === "Invited" ? "wait" : u.status === "Suspended" ? "alert" : "plain"}>{u.status}</Badge>
            {u.invitationChannel && <small>{u.invitationChannel} invitation{invitation?.destination ? ` to ${invitation.destination}` : ""}</small>}
            {u.status === "Invited" && u.invitationExpiresAt && <small>Expires {showDate(u.invitationExpiresAt.slice(0, 10))}</small>}
            {u.status === "Pending contact details" && <small>Add a personal email or phone to prepare an invitation.</small>}</>;
        } },
        { head: "Contacts", cell: (u) => {
          const employee = employeeFor(u);
          if (!employee) return "Linked employee missing";
          const contacts = employeeAccountContacts(employee);
          return <><small>Personal email: {contacts.personalEmail || "Missing"} · {u.personalEmailVerifiedAt ? "Verified" : "Unverified"}</small>
            <small>Phone: {contacts.phone || "Missing"} · {u.phoneVerifiedAt ? "Verified" : "Unverified"}</small>
            <small>Work email: {contacts.workEmail || "Missing"} · {u.workEmailVerifiedAt ? "Verified" : "Unverified"}</small>
            <span className="actions">
              {contacts.personalEmail && !u.personalEmailVerifiedAt && <button className="quiet" onClick={() => verify(u, "personalEmail")}>Verify email (simulated)</button>}
              {contacts.phone && !u.phoneVerifiedAt && <button className="quiet" onClick={() => verify(u, "phone")}>Verify phone (simulated)</button>}
              <button className="quiet" onClick={() => setWorkFor(u.userId)}>Work email</button>
            </span></>;
        } },
        { head: "Actions", cell: (u) => <span className="actions">
          {u.status === "Pending contact details" && <button className="quiet" onClick={() => setContactFor(u.userId)}>Add contact</button>}
          {u.status === "Invited" && <><button className="quiet" onClick={() => { dispatch({ type: "activateAccount", userId: u.userId }); toast("Account activation simulated"); }}>Activate (simulated)</button><button className="quiet" onClick={() => { dispatch({ type: "resendInvitation", userId: u.userId }); toast("Invitation resend simulated"); }}>Resend (simulated)</button></>}
          {u.status === "Suspended" ? <button className="quiet" onClick={() => { dispatch({ type: "restoreAccount", userId: u.userId }); toast("Account restored"); }}>Restore</button> : u.userId !== state.user.userId && <button className="quiet" onClick={() => { dispatch({ type: "suspendAccount", userId: u.userId }); toast("Account suspended"); }}>Suspend</button>}
        </span> },
      ]} />
      <p>You can't change your own role. Another person with access to Settings has to do it. Suspending or restoring the last Settings administrator is blocked.</p>
      {open && <Drawer title="Give someone a role" onClose={() => setOpen(false)}><form onSubmit={(e) => { e.preventDefault(); if (!who) return; save([...state.users, createDefaultEmployeeUser(who, role)], `Gave ${who.name} the role ${role}`); setOpen(false); setWho(undefined); }}>
        <PickEmployee id="user-who" label="Employee" value={who} onPick={setWho} skip={(e) => special.has(e.id)} />
        <Field label="Role"><select id="user-role" value={role} onChange={(e) => setRole(e.target.value)}>{Object.keys(state.roles).map((r) => <option key={r}>{r}</option>)}</select></Field>
        <Notice><b>{role}</b> sees {state.roles[role].sees.toLowerCase()} and has {plural(state.roles[role].permissions.length, "permission")}. The account uses the employee's saved contact details.</Notice>
        <button disabled={!who}>Give this role</button></form></Drawer>}
      {contactUser && contactEmployee && <Drawer title={`Add invitation contact for ${contactUser.name}`} onClose={() => setContactFor(undefined)}><form onSubmit={(e) => {
        const f = formOf(e);
        const personalEmail = f.personalEmail.trim();
        const phone = f.phone.trim();
        if (!personalEmail && !phone) return toast("Enter a personal email or phone number.");
        dispatch(personalEmail ? { type: "updateAccountContact", userId: contactUser.userId, contact: "personalEmail", value: personalEmail } : { type: "updateAccountContact", userId: contactUser.userId, contact: "phone", value: phone });
        setContactFor(undefined);
        toast("Contact saved; invitation simulated");
      }}>
        <p>Personal email is preferred. If it is blank, the phone is used for a simulated SMS invitation.</p>
        <Field label="Personal email"><input id="account-personal-email" name="personalEmail" type="email" defaultValue={employeeAccountContacts(contactEmployee).personalEmail} /></Field>
        <Field label="Phone for SMS"><input id="account-phone" name="phone" type="tel" defaultValue={employeeAccountContacts(contactEmployee).phone} /></Field>
        <button>Save contact and simulate invitation</button>
      </form></Drawer>}
      {workUser && workEmployee && <Drawer title={`Work email for ${workUser.name}`} onClose={() => setWorkFor(undefined)}><form onSubmit={(e) => { const f = formOf(e); dispatch({ type: "updateWorkEmail", userId: workUser.userId, email: f.workEmail }); toast("Work email assigned as unverified"); }}>
        <p>Assigning or changing work email clears its verification. The personal email, role, identity and employment histories stay unchanged.</p>
        <Field label="Work email"><input id="account-work-email" name="workEmail" type="email" defaultValue={employeeAccountContacts(workEmployee).workEmail} required /></Field>
        <button>Assign as unverified</button>
        <button type="button" className="quiet" disabled={!employeeAccountContacts(workEmployee).workEmail || !!workUser.workEmailVerifiedAt} onClick={() => { dispatch({ type: "verifyAccountContact", userId: workUser.userId, contact: "workEmail" }); toast("Work email verification simulated"); }}>Verify work email (simulated)</button>
      </form></Drawer>}
    </>
  );
}

const newGroup: Group = { id: "", name: "", about: "", site: "", department: "", contract: "", managersOnly: false };
export function Groups() {
  const { state, org } = useStore();
  const { settings, save } = useSave();
  const [edit, setEdit] = useState<Group | null>(null);
  const members = (g: Group) => state.employees.filter((e) => inGroup(g, e, org));
  const rule = (g: Group) => [g.managersOnly && "managers", g.contract, g.department, g.site].filter(Boolean).join(", ") || "everyone";
  const set = (part: Partial<Group>) => setEdit((g) => g && { ...g, ...part });
  const now = edit ? members(edit) : [];
  return (
    <>
      <p>A group follows a rule, so people join and leave it as their record changes. Nobody is added by hand.</p>
      <div className="actions"><button onClick={() => setEdit(newGroup)}>Add a group</button></div>
      <DataTable rows={settings.groups} keyOf={(g) => g.id} empty="No groups yet." columns={[
        { head: "Group", cell: (g) => <><b>{g.name}</b><small>{g.about}</small></> }, { head: "Rule", cell: rule }, { head: "People now", num: true, cell: (g) => count(members(g).length) },
        { head: "", cell: (g) => <span className="actions"><button className="quiet" onClick={() => setEdit(g)}>Edit</button><button className="quiet" onClick={() => save({ groups: settings.groups.filter((x) => x !== g) }, `Removed the group ${g.name}`, "Group removed")}>Remove</button></span> },
      ]} />
      <Later>Groups will decide who gets a notice, a policy or access to an app.</Later>
      {edit && <Drawer title={edit.id ? `Edit ${edit.name}` : "Add a group"} onClose={() => setEdit(null)}><form onSubmit={(e) => { e.preventDefault(); const g = { ...edit, id: edit.id || `g${Date.now()}` }; save({ groups: edit.id ? settings.groups.map((x) => (x.id === g.id ? g : x)) : [...settings.groups, g] }, `Saved the group ${g.name}`); setEdit(null); }}>
        <Field label="Name"><input id="group-name" value={edit.name} onChange={(e) => set({ name: e.target.value })} required /></Field><Field label="What it is for"><input id="group-about" value={edit.about} onChange={(e) => set({ about: e.target.value })} /></Field>
        <div className="two"><Field label="Site"><select id="group-site" value={edit.site} onChange={(e) => set({ site: e.target.value })}><option value="">Any site</option>{SITES.map((s) => <option key={s.name}>{s.name}</option>)}</select></Field>
          <Field label="Department"><select id="group-department" value={edit.department} onChange={(e) => set({ department: e.target.value })}><option value="">Any department</option>{DEPARTMENTS.map((d) => <option key={d}>{d}</option>)}</select></Field>
          <Field label="Contract type"><select id="group-contract" value={edit.contract} onChange={(e) => set({ contract: e.target.value })}><option value="">Any contract</option><option>Casual</option><option>Contract</option><option>Permanent</option></select></Field></div>
        <Tick id="group-managers" label="Managers only" on={edit.managersOnly} set={(managersOnly) => set({ managersOnly })} />
        <Notice><b>{plural(now.length, "person", "people")} now.</b> {now.slice(0, 5).map((e) => e.name).join(", ")}{now.length > 5 && " and others"}</Notice>
        <button disabled={!edit.name.trim()}>Save group</button></form></Drawer>}
    </>
  );
}

export function Roles() {
  const { state, dispatch } = useStore();
  const toast = useToast();
  const [name, setName] = useState("HR manager");
  const [adding, setAdding] = useState(false);
  const role = state.roles[name] ?? state.roles["HR manager"];
  const users = state.users.filter((u) => u.role === name).length;
  const save = (roles: typeof state.roles, what: string) => {
    if (Object.values(roles).some((r) => breaksSeparation(r.permissions))) return toast("Not saved. One role can't both prepare and approve payroll.");
    if (!canChangeSettings(state.users, roles)) return toast("Not saved. At least one active user must be able to change settings.");
    dispatch({ type: "saveRoles", roles, what });
    toast("Saved");
  };
  const set = (change: Partial<RoleRules>, what: string) => save({ ...state.roles, [name]: { ...role, ...change } }, `${name}: ${what}`);
  const flip = (p: Permission, on: boolean) => set({ permissions: on ? [...role.permissions, p] : role.permissions.filter((x) => x !== p) }, `${on ? "allowed" : "removed"} "${p}"`);
  return (
    <>
      <p>A role says what someone may do and whose records they may see. Approving leave isn't here, because it always follows the org chart.</p>
      <div className="two role-pick"><Field label="Role"><select id="role-name" value={name} onChange={(e) => setName(e.target.value)}>{Object.keys(state.roles).map((r) => <option key={r}>{r}</option>)}</select></Field>
        <Field label="Sees the records of"><select id="role-sees" disabled={role.builtIn} value={role.sees} onChange={(e) => set({ sees: e.target.value as Sees }, `now sees ${e.target.value.toLowerCase()}`)}>{SCOPES_OF_VIEW.map((s) => <option key={s}>{s}</option>)}</select></Field></div>
      <p>{role.about}. {users ? `${plural(users, "user")} chosen by hand.` : "Nobody has been given it by hand."}</p>
      <div className="perms">{Object.entries(PERMISSION_GROUPS).map(([group, list]) => <fieldset key={group}><legend>{group}</legend>{list.map((p) => <Tick key={p} id={`perm-${p.toLowerCase().replace(/ /g, "-")}`} label={p} on={role.permissions.includes(p)} set={(on) => flip(p, on)} />)}</fieldset>)}</div>
      <div className="actions"><button className="quiet" onClick={() => setAdding(true)}>Add a role</button>{!role.builtIn && <button className="quiet" disabled={users > 0} onClick={() => { const { [name]: _, ...rest } = state.roles; save(rest, `Removed the role ${name}`); setName("HR manager"); }}>Remove this role</button>}</div>
      {adding && <Drawer title="Add a role" onClose={() => setAdding(false)}><form onSubmit={(e) => { const f = formOf(e); const n = f.name.trim(); if (state.roles[n]) return toast("A role with this name already exists."); save({ ...state.roles, [n]: { ...state.roles[f.copy], about: f.about.trim() || "Added by your company", builtIn: false } }, `Added the role ${n}`); setName(n); setAdding(false); }}>
        <Field label="Name"><input id="new-role-name" name="name" placeholder="Site HR officer" required /></Field><Field label="What it is for"><input id="new-role-about" name="about" /></Field>
        <Field label="Start with the permissions of" hint="You can change them next"><select id="new-role-copy" name="copy" defaultValue="Employee">{Object.keys(state.roles).map((r) => <option key={r}>{r}</option>)}</select></Field><button>Add role</button></form></Drawer>}
    </>
  );
}

export function ServiceAccounts() {
  const { state } = useStore();
  const { settings, save } = useSave();
  const [open, setOpen] = useState(false);
  const [scopes, setScopes] = useState<string[]>([]);
  return (
    <>
      <p>A service account lets another system use the REST API. It has an owner, an end date and only the access it needs.</p>
      <div className="actions"><button onClick={() => { setScopes([]); setOpen(true); }}>Add a service account</button></div>
      <DataTable rows={settings.services} keyOf={(s) => s.id} empty="No service accounts." columns={[
        { head: "Account", cell: (s) => <><b>{s.name}</b><small>Owner: {s.owner}</small></> }, { head: "Access", cell: (s) => s.scopes.join(", ") }, { head: "Ends", cell: (s) => showDate(s.expires) }, { head: "Status", cell: (s) => <Badge tone={s.on ? "good" : "plain"}>{s.on ? "On" : "Off"}</Badge> },
        { head: "", cell: (s) => <button className="quiet" onClick={() => save({ services: settings.services.map((x) => (x === s ? { ...s, on: !s.on } : x)) }, `Turned the service account ${s.name} ${s.on ? "off" : "on"}`)}>{s.on ? "Turn off" : "Turn on"}</button> },
      ]} />
      <Later>The server creates the secret key, shows it once and keeps only a fingerprint of it. This prototype makes no keys.</Later>
      {open && <Drawer title="Add a service account" onClose={() => setOpen(false)}><form onSubmit={(e) => { const f = formOf(e); save({ services: [...settings.services, { id: `s${Date.now()}`, name: f.name.trim(), owner: state.user.name, scopes, expires: f.expires, on: true }] }, `Added the service account ${f.name.trim()}`, "Service account added"); setOpen(false); }}>
        <Field label="Name"><input id="service-name" name="name" placeholder="Accounting sync" required /></Field><Field label="Ends on" hint="One year at most"><input id="service-expires" name="expires" type="date" min={TODAY} max="2027-12-31" defaultValue="2027-06-30" required /></Field>
        <fieldset><legend>Access</legend><div className="perms small">{SCOPES.map((s) => <Tick key={s} id={`scope-${s}`} label={s} on={scopes.includes(s)} set={(on) => setScopes(on ? [...scopes, s] : scopes.filter((x) => x !== s))} />)}</div></fieldset>
        <button disabled={!scopes.length}>Add account</button></form></Drawer>}
    </>
  );
}
