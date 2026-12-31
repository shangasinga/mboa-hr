import { useState } from "react";
import { isDate, showDate } from "../../data/dates";
import { SITES, SITE_LEADS } from "../../data/seed";
import type { Employee } from "../../data/types";
import { RULES } from "../../payroll/rules";
import { managerOrNextUp } from "../../state/approvals";
import { may } from "../../state/permissions";
import { useStore } from "../../state/store";
import { saveFile } from "../../ui/files";
import { Badge, DataTable, Field, Notice, count, money, useToast } from "../../ui/kit";
import { MODULES, SUPPORT_LEVELS, type ModuleId } from "../../settings/defaults";
import { useSession } from "../../auth/session";
import { Later, PickEmployee, Tick, formOf, useSave } from "./parts";

export function CompanyProfile() {
  const { state, org } = useStore();
  const { settings, save } = useSave();
  const c = settings.company;
  return (
    <>
      <form className="narrow" onSubmit={(e) => { const f = formOf(e); save({ company: { ...c, ...f } }, "Changed the company profile"); }}>
        <div className="two"><Field label="Company name" hint="Shown in the menu and on the overview"><input id="company-name" name="name" defaultValue={c.name} required /></Field><Field label="Registered name"><input id="company-legal" name="legalName" defaultValue={c.legalName} required /></Field>
          <Field label="Country"><input id="company-country" name="country" defaultValue={c.country} required /></Field><Field label="Head office"><input id="company-address" name="address" defaultValue={c.address} /></Field><Field label="HR email"><input id="company-email" name="hrEmail" type="email" defaultValue={c.hrEmail} required /></Field></div><button>Save profile</button></form>
      <section><h2>Sites</h2><DataTable rows={SITES} keyOf={(s) => s.name} empty="" columns={[{ head: "Site", cell: (s) => <b>{s.name}</b> }, { head: "State", cell: (s) => s.state }, { head: "Plant manager", cell: (s) => org.get(SITE_LEADS[s.name].plant)?.name }, { head: "HR business partner", cell: (s) => org.get(SITE_LEADS[s.name].hrbp)?.name }, { head: "People", num: true, cell: (s) => count(state.employees.filter((e) => e.status === "Active" && e.site === s.name).length) }]} /></section>
    </>
  );
}

export function Region() {
  const { settings, save } = useSave();
  const s = settings.system;
  const pick = (key: keyof typeof s, label: string, options: string[]) => <Field label={label}><select id={`system-${key}`} name={key} defaultValue={s[key]}>{options.map((o) => <option key={o}>{o}</option>)}</select></Field>;
  return (
    <>
      <form className="narrow" onSubmit={(e) => { save({ system: { ...s, ...formOf(e) } }, "Changed language and region"); }}><div className="two">{pick("language", "Language", ["English", "French", "Hausa", "Yoruba", "Igbo"])}{pick("timeZone", "Time zone", ["Africa/Lagos", "Africa/Douala", "Africa/Libreville", "Africa/Ndjamena"])}{pick("dateFormat", "Date format", ["31 Dec 2026", "31/12/2026", "2026-12-31"])}{pick("currency", "Currency", ["Nigerian naira (₦)", "Central African franc (FCFA)"])}{pick("workWeek", "Working week", ["Monday to Saturday", "Monday to Friday", "Every day, by shift"])}</div><button>Save</button></form>
      <Later>Your choice is kept on this page, but the screens stay in English, naira and a Monday to Saturday week for now.</Later>
      <Holidays />
    </>
  );
}

function Holidays() {
  const { settings, save } = useSave();
  const list = [...settings.holidays].sort((a, b) => a.date.localeCompare(b.date));
  return <section><h2>Public holidays used in leave counts</h2><p>Leave days skip these dates. Provisional dates depend on a government announcement: change the date if needed, then confirm it. Leave already requested keeps its original count.</p>
    <DataTable rows={list} keyOf={(h) => String(settings.holidays.indexOf(h))} empty="No holidays yet." pageSize={40} columns={[
      { head: "Holiday", cell: (h) => <b>{h.name}</b> },
      { head: "Date", cell: (h) => <input type="date" aria-label={`Date of ${h.name}`} value={h.date} onChange={(e) => { if (isDate(e.target.value)) save({ holidays: settings.holidays.map((x) => (x === h ? { ...h, date: e.target.value } : x)) }, `Moved ${h.name} to ${e.target.value}`); }} /> },
      { head: "Status", cell: (h) => <Badge tone={h.provisional ? "wait" : "good"}>{h.provisional ? "Provisional" : "Confirmed"}</Badge> },
      { head: "", cell: (h) => <span className="actions">{h.provisional && <button className="quiet" onClick={() => save({ holidays: settings.holidays.map((x) => (x === h ? { ...h, provisional: undefined } : x)) }, `Confirmed ${h.name}`)}>Confirm</button>}<button className="quiet" onClick={() => save({ holidays: settings.holidays.filter((x) => x !== h) }, `Removed ${h.name}`, "Holiday removed")}>Remove</button></span> },
    ]} />
    <form className="narrow" onSubmit={(e) => { const form = e.currentTarget, f = formOf(e); save({ holidays: [...settings.holidays, { date: f.date, name: f.name.trim(), provisional: Boolean(f.provisional) || undefined }] }, `Added ${f.name.trim()}`, "Holiday added"); form.reset(); }}>
      <div className="two"><Field label="New holiday"><input id="holiday-name" name="name" required /></Field><Field label="Date"><input id="holiday-date" name="date" type="date" required /></Field></div>
      <label className="tick"><input id="holiday-provisional" name="provisional" type="checkbox" /> Provisional until announced</label><button>Add holiday</button></form></section>;
}

export function Modules() {
  const { settings, save } = useSave();
  const notes: Record<ModuleId, string> = { shifts: "Who works day, afternoon and night", performance: "Goals, reviews and ratings", compensation: "Pay grades, raises and the yearly pay review", payroll: "Monthly inputs, overtime, payroll, payslips and reports" };
  return (
    <>
      <p>Turn a module off to hide it from everyone. Its records stay safe, and come back when you turn it on.</p>
      <div className="stack">{(Object.keys(MODULES) as ModuleId[]).map((m) => <Tick key={m} id={`module-${m}`} label={MODULES[m]} note={notes[m]} on={settings.modules[m]} set={(on) => save({ modules: { ...settings.modules, [m]: on } }, `Turned ${MODULES[m]} ${on ? "on" : "off"}`)} />)}<Tick id="module-core" label="Core HR, leave and approvals" note="Always on, because every other module needs them" on off set={() => {}} /></div>
    </>
  );
}

export function ApprovalRules() {
  const { org, company } = useStore();
  const [who, setWho] = useState<Employee>();
  const now = who && managerOrNextUp(who.managerId, company);
  const rows = [
    { what: "Leave", first: "Line manager", then: "Nobody else", away: "The next manager up" }, { what: "Transfer", first: "Current line manager", then: "New line manager, then the HR business partner updates the reporting line", away: "The next manager up" },
    { what: "Salary change", first: "Finance head", then: "CEO", away: "It waits" }, { what: "Exit", first: "Line manager", then: "HR manager. Finance releases final pay", away: "The next manager up" }, { what: "Yearly pay review", first: "Finance head", then: "CEO", away: "It waits" }, { what: "Monthly payroll", first: "Finance head", then: "CEO, then HR locks it", away: "It waits" },
  ];
  return (
    <>
      <p>Approvers come from the org chart, so there is no separate list to keep up to date. HR can't approve leave, except for people who report to them.</p>
      <DataTable rows={rows} keyOf={(r) => r.what} empty="" columns={[{ head: "Request", cell: (r) => <b>{r.what}</b> }, { head: "First", cell: (r) => r.first }, { head: "Then", cell: (r) => r.then }, { head: "If away", cell: (r) => r.away }]} />
      <p>A manager is away when they have approved leave today or are marked absent. Salary changes skip line managers, because line managers can't see pay.</p>
      <section className="narrow"><h2>Check who would be contacted</h2><PickEmployee id="check-who" label="Employee asking for leave" value={who} onPick={setWho} />
        {who && <Notice>{now ? <><b>{now.person.name}</b>, {now.person.role}{now.standsInFor && `, because ${now.standsInFor.name} is away`}.</> : who.managerId ? "Nobody above is available today." : "Nobody. This person is at the top, so leave is recorded without approval."} Reporting line: {org.chain(who.id).map((m) => m.name).join(", then ") || "none"}.</Notice>}</section>
    </>
  );
}

export function Rates() {
  const r = RULES.at(-1)!;
  const pct = (n: number) => `${+(n * 100).toFixed(1)}%`;
  let from = 0;
  return (
    <>
      <p>In force from {showDate(r.effectiveFrom)}. New rates are added with a start date, so old payrolls never change.</p>
      <div className="split"><section><h2>PAYE</h2><div className="scroll"><table><thead><tr><th>Yearly taxable pay</th><th className="num">Rate</th></tr></thead><tbody>{r.taxBands.map((b) => { const start = from; from += b.width ?? 0; return <tr key={start}><td>{b.width ? `${start ? "Next" : "First"} ${money(b.width)}` : `Above ${money(start)}`}</td><td className="num">{pct(b.rate)}</td></tr>; })}</tbody></table></div></section>
        <section><h2>Contributions and limits</h2><dl className="rows">{[["National minimum wage", `${money(r.minimumWage)} a month`], ["Pension, employee and company", `${pct(r.pensionEmployee)} and ${pct(r.pensionEmployer)}`], ["NSITF and ITF, company", `${pct(r.nsitf)} each`], ["NHF, by consent", pct(r.nhf)], ["Rent relief", `${pct(r.rentReliefRate)} of rent, up to ${money(r.rentReliefCap)}`]].map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
          <h2>Monthly payroll inputs</h2><p>Normal monthly salary is the default. HR imports or enters unpaid days, half-pay days and other exceptions, then confirms the complete set before calculation.</p><p>Leave days and carry over are in <a href="#leave">Leave, under Policies</a>.</p></section></div>
    </>
  );
}

export function Security() {
  const { state } = useStore();
  const { settings, save } = useSave();
  const { demo, email } = useSession();
  const s = settings.security;
  const set = (part: Partial<typeof s>, what: string) => save({ security: { ...s, ...part } }, what);
  return (
    <>
      <Notice>{demo && !email ? "This is the demo, so there is no sign-in. The app asks for one as soon as it is built with your Firebase settings." : "Sign-in is on, through Firebase."}</Notice>
      <div className="split"><section><h2>Ways to sign in</h2><div className="stack"><Tick id="sign-password" label="Work email and password" note="Always on" on off set={() => {}} /><Tick id="sign-google" label="Google account" on={s.google} set={(google) => set({ google }, `Turned Google sign-in ${google ? "on" : "off"}`)} /><Tick id="sign-sso" label="Company single sign-on" note="Microsoft Entra ID, Okta or another SAML or OpenID provider" on={s.sso} set={(sso) => set({ sso }, `Turned single sign-on ${sso ? "on" : "off"}`)} /></div>
        <h2>Ask for a second step</h2><div className="stack">{Object.keys(state.roles).map((r) => <Tick key={r} id={`step-${r}`} label={r} on={s.twoStep.includes(r)} set={(on) => set({ twoStep: on ? [...s.twoStep, r] : s.twoStep.filter((x) => x !== r) }, `Second sign-in step for ${r} ${on ? "on" : "off"}`)} />)}</div></section>
        <section><h2>Sessions and passwords</h2><Field label="Sign out after no activity for"><select id="idle" value={s.idleMinutes} onChange={(e) => set({ idleMinutes: Number(e.target.value) }, `Sign out after ${e.target.value} minutes`)}>{[10, 15, 30, 60].map((n) => <option key={n} value={n}>{n} minutes</option>)}</select></Field><Field label="Shortest password"><select id="min-password" value={s.minPassword} onChange={(e) => set({ minPassword: Number(e.target.value) }, `Shortest password is ${e.target.value} characters`)}>{[8, 10, 12, 14].map((n) => <option key={n} value={n}>{n} characters</option>)}</select></Field>
          <Field label="Only allow these networks" hint="One address per line. Leave empty to allow any network."><textarea id="ips" rows={3} defaultValue={s.allowedIps} onBlur={(e) => e.target.value !== s.allowedIps && set({ allowedIps: e.target.value }, "Changed allowed networks")} /></Field></section></div>
      <Later>Signing out after no activity works with real sign-in today. The second step, single sign-on and password length are switched on in Firebase, and network limits are checked by the server.</Later>
    </>
  );
}

export function Notifications() {
  const { settings, save } = useSave();
  const set = (key: string, part: { app?: boolean; email?: boolean }) => save({ notices: settings.notices.map((n) => (n.key === key ? { ...n, ...part } : n)) }, "Changed notifications");
  return <><DataTable rows={settings.notices} keyOf={(n) => n.key} empty="" columns={[{ head: "When", cell: (n) => <b>{n.what}</b> }, { head: "Who is told", cell: (n) => n.who }, { head: "In the app", cell: (n) => <input id={`app-${n.key}`} type="checkbox" aria-label={`${n.what}, in the app`} checked={n.app} onChange={(e) => set(n.key, { app: e.target.checked })} /> }, { head: "Email", cell: (n) => <input id={`email-${n.key}`} type="checkbox" aria-label={`${n.what}, by email`} checked={n.email} onChange={(e) => set(n.key, { email: e.target.checked })} /> }]} /><Later>No email leaves the prototype. Emails will carry a link, never a salary or a medical detail.</Later></>;
}

export function ServiceLevels() {
  const { settings, save } = useSave();
  const s = settings.sla;
  const days = (key: "reminderDays" | "hrDays", label: string, hint: string) => <Field label={label} hint={hint}><select id={`sla-${key}`} value={s[key]} onChange={(e) => save({ sla: { ...s, [key]: Number(e.target.value) } }, `${label}: ${e.target.value} working days`)}>{[1, 2, 3, 5].map((n) => <option key={n} value={n}>{n} working {n === 1 ? "day" : "days"}</option>)}</select></Field>;
  return (
    <>
      <section><h2>Inside your company</h2><div className="two narrow">{days("reminderDays", "Remind the approver after", "Then every day until they decide")}{days("hrDays", "HR updates a transfer within", "Counted from the last approval")}</div></section>
      <section><h2>What we promise customers</h2><p>These are proposed targets, not signed promises. Agree on them with each customer first.</p>
        <dl className="facts"><div><dt>Available</dt><dd>{s.uptime}</dd></div><div><dt>After a failure</dt><dd>{s.restoreTime}</dd></div><div><dt>Data at risk</dt><dd>{s.restorePoint}</dd></div></dl>
        <DataTable rows={SUPPORT_LEVELS} keyOf={(l) => l.level} empty="" columns={[{ head: "Priority", cell: (l) => <b>{l.level}</b> }, { head: "Means", cell: (l) => l.means }, { head: "First answer", cell: (l) => l.reply }, { head: "Fixed in", cell: (l) => l.fixed }]} /></section>
      <Later>Reminders need a server that keeps running. So does measuring how long the app was available.</Later>
    </>
  );
}

export function AuditLog() {
  const { state } = useStore();
  const toast = useToast();
  const [q, setQ] = useState("");
  const rows = state.audit.filter((a) => `${a.who} ${a.what}`.toLowerCase().includes(q.toLowerCase().trim()));
  const safe = (t: string) => `"${(/^[=+\-@]/.test(t) ? `'${t}` : t).replace(/"/g, '""')}"`;
  if (!may(state, "See company payroll")) return <Notice>Your role can't see this list, because it can include pay.</Notice>;
  return <><p>Every change, who made it and when. Nobody can edit or delete this list.</p><div className="two role-pick"><Field label="Search"><input id="audit-search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Person or change" /></Field><div className="actions"><button className="quiet" onClick={async () => toast(await saveFile("audit-log.csv", ["When,Who,What", ...rows.map((a) => [a.when, a.who, a.what].map(safe).join(","))].join("\n")))}>Download as CSV</button></div></div>
    <DataTable key={q} rows={rows} keyOf={(a) => String(a.id)} empty="No change matches." columns={[{ head: "When", cell: (a) => a.when }, { head: "Who", cell: (a) => a.who }, { head: "What", cell: (a) => a.what }]} /></>;
}

export function Privacy() {
  const { settings, save } = useSave();
  const r = settings.retention;
  const years = (key: keyof typeof r, label: string) => <Field label={label}><select id={`keep-${key}`} value={r[key]} onChange={(e) => save({ retention: { ...r, [key]: Number(e.target.value) } }, `${label}: ${e.target.value} years`)}>{[3, 5, 6, 7, 10].map((n) => <option key={n} value={n}>{n} years</option>)}</select></Field>;
  return (
    <>
      <section><h2>How long records are kept</h2><div className="two">{years("employeeYears", "Employee records, after they leave")}{years("attendanceYears", "Monthly payroll inputs and runs")}{years("auditYears", "Audit log")}</div><p>These periods are starting points. Ask your lawyer to confirm them against tax, labour and data protection law.</p></section>
      <div className="split"><section><h2>When an employee asks about their data</h2><ol className="numbered"><li>HR confirms who is asking.</li><li>The employee gets a copy of their record.</li><li>HR corrects mistakes, and the audit log keeps the change.</li><li>Records the law still needs are kept. The rest is deleted.</li></ol></section>
        <section><h2>Backups</h2><dl className="rows"><div><dt>How often</dt><dd>Every day</dd></div><div><dt>Kept for</dt><dd>30 days</dd></div><div><dt>Restore test</dt><dd>Every three months</dd></div></dl></section></div>
      <Later>Nothing is stored yet, so there is nothing to delete or back up.</Later>
    </>
  );
}
