/** Parts of an employee's record that both HR and the employee see. */
import { useState, type FormEvent } from "react";
import { employmentLetter, type Letter, type LetterKind } from "../core/letters";
import { levelOf, makesLoop, managersFor } from "../core/people";
import { accumulatedService, currentPositionStart, formatDuration, nextWorkAnniversary, notProvided, reportCounts, tenure, timeInCurrentPosition } from "../core/profile";
import { PERIOD, TODAY, addDays, addMonths, showDate, workingDays } from "../data/dates";
import { COMPANY, DEPARTMENTS, SITES, SITE_LEADS } from "../data/seed";
import { totalSalary, type Employee } from "../data/types";
import { calculatePay, emptyYtd } from "../payroll/calculate";
import { rulesFor } from "../payroll/rules";
import { maskedAccount, maskedPensionPin, visibleLetters } from "../state/access";
import { may } from "../state/permissions";
import { useStore, type AppState } from "../state/store";
import { LetterView, WarningBadge } from "./letter-view";
import { Badge, DataTable, Drawer, Field, Notice, money, useToast } from "../ui/kit";
import { PayTrace } from "./payslips";

export type Rows = [string, string][];
export const Facts = ({ rows }: { rows: Rows }) => <dl className="rows">{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v.startsWith("Missing") ? <span className="miss">{v}</span> : v}</dd></div>)}</dl>;

export function PersonLink({ id, note }: { id?: string; note?: string }) {
  const { org } = useStore();
  const e = org.get(id);
  if (!e) return <>None</>;
  const text = <><b>{e.name}</b><small>{note ?? e.role}</small></>;
  return <a className="person" href={`#chart-${e.id}`}>{text}</a>;
}

export function JobDetails({ employee: e }: { employee: Employee }) {
  const { org } = useStore();
  const level = levelOf(e, org);
  const team = org.reports(e.id).length;
  const [first, second] = org.chain(e.id);
  return (
    <div className="split">
      <section><h2>Job</h2><Facts rows={[
        ["Designation", e.role], ["Department", e.department], ["Site and team", `${e.site}, ${e.team}`], ["Contract type", e.type === "Contract" ? "Fixed-term contract" : e.type], ["Employment type", e.basis],
        ["Hiring date", showDate(e.startDate)], ...(e.exitDate ? [["Left", showDate(e.exitDate)] as [string, string]] : []), ["Level", String(level.number)], ["Why this level", level.why], ["Is a manager", team ? `Yes, ${team} ${team === 1 ? "reportee" : "reportees"}` : "No"],
      ]} />{e.nextMove && <Notice tone="alert">Moves to {e.nextMove.department}, {e.nextMove.site} on {showDate(e.nextMove.from)} as {e.nextMove.role}.</Notice>}</section>
      <section><h2>Reporting line</h2><dl className="rows people"><div><dt>First line manager</dt><dd><PersonLink id={first?.id} /></dd></div><div><dt>Second line manager</dt><dd><PersonLink id={second?.id} /></dd></div><div><dt>HR business partner</dt><dd><PersonLink id={e.hrbpId} /></dd></div></dl>
        {team > 0 && <><h2>Reportees</h2><ul className="chips">{org.reports(e.id).slice(0, 12).map((r) => <li key={r.id}><PersonLink id={r.id} /></li>)}</ul>{team > 12 && <p><a href={`#chart-${e.id}`}>See all {team} in the org chart</a></p>}</>}</section>
    </div>
  );
}

/** A normal full-month projection, clearly separate from captured payslips. */
export function PayBreakdown({ employee: e }: { employee: Employee }) {
  const { state } = useStore();
  const days = workingDays(PERIOD.start, PERIOD.end).length;
  const pay = calculatePay({
    salary: e.salary, workingDays: days, daysPayable: days,
    overtimeOnPayroll: 0, overtimeInCash: 0, bonus: 0, noticePay: 0, accruedLeavePay: 0, terminationCompensation: 0,
    otherDeductions: 0, yearlyRent: e.rent.proof ? e.rent.yearlyRent : 0, inPension: e.pensionEligible, inNhf: e.nhfConsent,
    minimumWageApplies: e.basis === "Full-time", ytdBefore: emptyYtd(),
  }, rulesFor(PERIOD.end));
  return (
    <>
      <dl className="facts"><div><dt>Gross salary a month</dt><dd>{money(pay.gross)}</dd></div><div><dt>Deductions</dt><dd>{money(pay.gross - pay.net)}</dd></div><div className="hot"><dt>Net salary a month</dt><dd>{money(pay.net)}</dd></div><div><dt>Gross salary a year</dt><dd>{money(pay.gross * 12)}</dd></div></dl>
      <div className="split"><section><h2>Salary components</h2><Facts rows={[["Basic", money(e.salary.basic)], ["Housing", money(e.salary.housing)], ["Transport", money(e.salary.transport)], ["Other", money(e.salary.other)]]} />{e.nextPay && <Notice tone="alert">Gross salary changes to {money(totalSalary(e.nextPay.salary))} on {showDate(e.nextPay.from)}.</Notice>}<p><a className="profile-payslip-link" href={`#payslip-${e.id}`}>Open actual captured payslips</a></p></section>
        <section><h2>How the projection is worked out</h2><article className="paper"><PayTrace line={{ ...pay, employee: e, period: PERIOD.key, workingDays: days, scheduledDays: days, daysPayable: days, unpaidDays: 0, halfPayDays: 0 }} /></article></section></div>
      <section><h2>Payment and tax</h2><Facts rows={[["Pay grade", e.grade], ["Bank", `${e.bank ?? "Not provided"}, ${e.account ? maskedAccount(state, e) : "Not provided"}`], ["Pension", e.pensionEligible ? `${e.pensionAdmin ?? "Not provided"}, ${e.pensionPin ? maskedPensionPin(state, e) : "Not provided"}` : "Not eligible"], ["Tax ID", e.taxId ?? "Not provided"], ["PAYE goes to", e.taxResident ? `${e.residenceState} State` : "Nigeria Revenue Service"], ["Yearly rent", e.rent.yearlyRent ? `${money(e.rent.yearlyRent)}, ${e.rent.proof ? "proof received" : "no proof, so no relief"}` : "Not declared"], ["Housing fund (NHF)", e.nhfConsent ? "Joined" : "Not joined"]]} /><p>This is a normal full-month projection, not an actual payslip.</p></section>
    </>
  );
}

export function lettersFor(state: AppState, e: Employee): Letter[] {
  const first = employmentLetter(e);
  return [...state.letters.filter((l) => l.employeeId === e.id), ...(first ? [first] : [])].sort((a, b) => (a.date < b.date ? 1 : -1));
}

export function Letters({ employee: e, own }: { employee: Employee; own?: boolean }) {
  const { state, dispatch } = useStore();
  const [open, setOpen] = useState<Letter | null>(null);
  const rows = visibleLetters(state, lettersFor(state, e), e.id);
  const openLetter = (l: Letter) => { setOpen(l); if (own && l.kind !== "Employment") dispatch({ type: "openLetter", id: l.id }); };
  const read = (l: Letter) => l.kind === "Employment" || state.opened[l.id];
  return <><DataTable rows={rows} keyOf={(l) => l.id} empty="No letters yet." columns={[
    { head: "Letter", cell: (l) => <><button className="link" onClick={() => openLetter(l)}><b>{l.title}</b></button><small>{l.kind}</small><WarningBadge letter={l} />{l.kind === "Warning" && <small>{l.response ? "Response sent" : own ? "You can respond" : "No response yet"}</small>}</> }, { head: "Date", cell: (l) => showDate(l.date) },
    { head: own ? "Status" : "Opened by the employee", cell: (l) => (read(l) ? (state.opened[l.id] ? showDate(state.opened[l.id]) : "Given on joining") : <Badge tone="wait">{own ? "New" : "Not yet"}</Badge>) },
    { head: "", cell: (l) => <button className="quiet" onClick={() => openLetter(l)}>Open</button> },
  ]} />{open && <LetterView letter={open} onClose={() => setOpen(null)} />}</>;
}

export function IssueLetter({ employee: e, onClose }: { employee: Employee; onClose: () => void }) {
  const { state, dispatch } = useStore();
  const toast = useToast();
  const kinds: Record<string, [string, string]> = {
    Confirmation: ["Your appointment is confirmed", "You have completed your probation. Your appointment is confirmed from today."],
    Commendation: ["Thank you for your work", "We want to thank you for "], Warning: ["Written warning", "This letter is a written warning about "], Other: ["", ""],
  };
  const [kind, setKind] = useState("Confirmation");
  const send = (ev: FormEvent<HTMLFormElement>) => {
    ev.preventDefault();
    const f = Object.fromEntries(new FormData(ev.currentTarget)) as Record<string, string>;
    dispatch({ type: "issueLetter", letter: { employeeId: e.id, kind: kind as LetterKind, date: TODAY, title: f.title.trim(), body: f.body.split(/\n+/).map((x) => x.trim()).filter(Boolean), signedBy: `${state.user.name}, ${state.user.role}`, expires: kind === "Warning" ? f.expires : undefined } });
    toast(`Letter sent to ${e.name}`);
    onClose();
  };
  return (
    <Drawer title={`Letter to ${e.name}`} onClose={onClose}><p>Salary, promotion and transfer letters are written automatically when those changes are approved.</p>
      <form onSubmit={send} key={kind}><Field label="Type"><select id="letter-kind" value={kind} onChange={(ev) => setKind(ev.target.value)}>{Object.keys(kinds).map((k) => <option key={k}>{k}</option>)}</select></Field>
        {kind === "Warning" && <Field label="Warning ends on" hint="After this date it no longer counts. The employee can respond in writing."><input id="letter-expires" name="expires" type="date" min={addDays(TODAY, 1)} defaultValue={`${addMonths(TODAY.slice(0, 7), 6)}-30`} required /></Field>}
        <Field label="Title"><input id="letter-title" name="title" defaultValue={kinds[kind][0]} required /></Field><Field label="Letter"><textarea id="letter-body" name="body" rows={8} defaultValue={kinds[kind][1]} required /></Field><button>Send letter</button></form></Drawer>
  );
}

export function TransferForm({ employee: e, onClose }: { employee: Employee; onClose: () => void }) {
  const { state, dispatch, org } = useStore();
  const toast = useToast();
  const [site, setSite] = useState(e.site);
  const [department, setDepartment] = useState(e.department);
  const leaders = managersFor(state.employees, org, site, department, SITE_LEADS[site].plant).filter((m) => !makesLoop(org, e.id, m.id));
  const [managerId, setManagerId] = useState(e.managerId ?? "");
  const manager = leaders.some((m) => m.id === managerId) ? managerId : leaders[0]?.id ?? "";
  const [role, setRole] = useState(e.role);
  const waiting = state.approvals.some((a) => ["Waiting", "To update"].includes(a.status) && a.body.kind === "transfer" && a.body.employeeId === e.id);
  const same = site === e.site && department === e.department && manager === e.managerId && role.trim() === e.role;
  const team = org.reports(e.id).length;
  const send = (ev: FormEvent<HTMLFormElement>) => {
    ev.preventDefault();
    const f = Object.fromEntries(new FormData(ev.currentTarget)) as Record<string, string>;
    dispatch({ type: "ask", body: { kind: "transfer", employeeId: e.id, move: { site, department, role: role.trim(), managerId: manager }, effective: f.effective, reason: f.reason.trim() } });
    toast("Transfer sent to the managers");
    onClose();
  };
  return (
    <Drawer title={`Transfer ${e.name}`} onClose={onClose}><form onSubmit={send}>
      <p>Now {e.role} in {e.department}, {e.site}, reporting to {org.get(e.managerId)?.name ?? "nobody"}.</p>
      {waiting && <Notice tone="alert">A transfer for this employee is already waiting.</Notice>}
      <div className="two"><Field label="New site"><select id="move-site" value={site} onChange={(ev) => setSite(ev.target.value)}>{SITES.map((s) => <option key={s.name}>{s.name}</option>)}</select></Field>
        <Field label="New department"><select id="move-department" value={department} onChange={(ev) => setDepartment(ev.target.value)}>{DEPARTMENTS.map((d) => <option key={d}>{d}</option>)}</select></Field>
        <Field label="New designation"><input id="move-role" value={role} onChange={(ev) => setRole(ev.target.value)} required /></Field>
        <Field label="New line manager"><select id="move-manager" value={manager} onChange={(ev) => setManagerId(ev.target.value)}>{leaders.map((m) => <option key={m.id} value={m.id}>{m.name}, {m.role}</option>)}</select></Field>
        <Field label="Starts"><select id="move-date" name="effective" defaultValue="2027-01-01"><option value={TODAY}>Today, {showDate(TODAY)}</option><option value="2027-01-01">1 January 2027</option><option value="2027-02-01">1 February 2027</option></select></Field></div>
      <Field label="Reason"><input id="move-reason" name="reason" required /></Field>
      {team > 0 && <Notice tone="alert">{e.name} manages {team} people. On the start date they will report to {org.get(e.managerId)?.name}.</Notice>}
      <Notice>{org.get(e.managerId)?.name ?? "The current manager"}{manager !== e.managerId && ` and ${org.get(manager)?.name}`} must approve. Then {org.get(e.hrbpId)?.name ?? "HR"} updates the reporting line, and the employee gets a transfer letter.</Notice>
      <button disabled={same || waiting || !manager || !role.trim()}>Send for approval</button></form></Drawer>
  );
}

export const PROFILE_SECTIONS = ["Overview", "Basic Info", "Personal", "Personal contact details", "Identification", "Work", "Work contact details", "Family Details", "Financial", "Payroll", "Employment", "Leave", "Letters", "Performance", "Documents", "History"] as const;
export type ProfileSection = (typeof PROFILE_SECTIONS)[number];
/** The order people look things up in. The section ids stay the same; only the grouping and labels are for reading. */
export const PROFILE_GROUPS: [string, ProfileSection[]][] = [
  ["Summary", ["Overview"]],
  ["Personal", ["Basic Info", "Personal", "Personal contact details", "Identification", "Family Details"]],
  ["Job", ["Work", "Work contact details", "Employment", "Performance", "History"]],
  ["Pay", ["Payroll", "Financial"]],
  ["Leave and files", ["Leave", "Letters", "Documents"]],
];
export const SECTION_NAMES: Partial<Record<ProfileSection, string>> = { "Basic Info": "Names", Personal: "Personal details", "Personal contact details": "Personal contacts", "Family Details": "Family", Work: "Job and reporting line", "Work contact details": "Work contacts", Employment: "Contract and hours", Payroll: "Salary", Financial: "Bank details" };
const providedDate = (value?: string) => value ? showDate(value) : "Not provided";

function ProfileFacts({ title, rows }: { title: string; rows: Rows }) {
  return <section className="profile-facts"><h2>{title}</h2><Facts rows={rows} /></section>;
}

export function WorkHistory({ employee: e }: { employee: Employee }) {
  const { org } = useStore();
  const rows = [...(e.workHistory ?? [])].sort((a, b) => b.effectiveDate.localeCompare(a.effectiveDate));
  return <DataTable rows={rows} keyOf={(row) => `${row.effectiveDate}-${row.changeType}-${row.jobTitle}`} empty="No work history has been recorded." columns={[
    { head: "Effective date", cell: (row) => showDate(row.effectiveDate) },
    { head: "Job title", cell: (row) => notProvided(row.jobTitle) },
    { head: "Reports to", cell: (row) => notProvided(row.reportsToName ?? org.get(row.reportsTo)?.name ?? row.reportsTo) },
    { head: "Department", cell: (row) => notProvided(row.department) },
    { head: "Site", cell: (row) => notProvided(row.site) },
    { head: "Change type", cell: (row) => row.changeType },
    { head: "Reason", cell: (row) => notProvided(row.reason) },
    { head: "Changed by", cell: (row) => notProvided(row.changedBy) },
    { head: "End effective date", cell: (row) => providedDate(row.endEffectiveDate) },
    { head: "Sub department", cell: (row) => notProvided(row.subDepartment) },
    { head: "Function", cell: (row) => notProvided(row.function) },
    { head: "Work region", cell: (row) => notProvided(row.workRegion) },
    { head: "Work country", cell: (row) => notProvided(row.workCountry) },
    { head: "Office/field based", cell: (row) => notProvided(row.officeFieldBased) },
    { head: "SAP codes", cell: (row) => row.sapCodes ? [row.sapCodes.companyCode, row.sapCodes.personnelArea, row.sapCodes.personnelSubarea].filter(Boolean).join(" / ") || "Not provided" : "Not provided" },
    { head: "Work location", cell: (row) => notProvided(row.workLocation) },
  ]} />;
}

export function SalaryHistory({ employee: e }: { employee: Employee }) {
  const rows = [...(e.salaryHistory ?? [])].sort((a, b) => b.effectiveDate.localeCompare(a.effectiveDate));
  return <DataTable rows={rows} keyOf={(row) => `${row.effectiveDate}-${row.baseSalary}-${row.reason}`} empty="No salary history has been recorded." columns={[
    { head: "Effective date", cell: (row) => showDate(row.effectiveDate) },
    { head: "Base salary", cell: (row) => money(row.baseSalary), num: true },
    { head: "Pay period", cell: (row) => row.payPeriod },
    { head: "Reason", cell: (row) => notProvided(row.reason) },
    { head: "Changed by", cell: (row) => notProvided(row.changedBy) },
    { head: "Grade", cell: (row) => notProvided(row.grade) },
    { head: "Increase percent", cell: (row) => `${row.increasePercent.toFixed(2)}%`, num: true },
  ]} />;
}

export function ProfileSectionView({ employee: e, section }: { employee: Employee; section: ProfileSection }) {
  const { state, org } = useStore();
  const profile = e.profile;
  const names = profile?.name;
  const contacts = profile?.contacts;
  const family = profile?.family;
  const employment = profile?.employment;
  const manager = org.get(e.managerId);
  const secondManager = org.chain(e.id)[1];
  const hrbp = org.get(e.hrbpId);
  const reports = reportCounts(org, e.id);
  const originalStart = e.employmentHistory[0]?.startDate ?? e.serviceDate;
  const functionalHead = state.employees.find((person) => person.id !== e.id && person.site === e.site && person.department === e.department && /manager|head/i.test(person.role));

  if (section === "Overview") return <ProfileFacts title="Overview" rows={[
    ["Reports to", notProvided(manager?.name)], ["Employment type", notProvided(e.basis)], ["Accumulated tenure", formatDuration(accumulatedService(e))],
    ["Work mobile", notProvided(contacts?.work?.mobile)], ["Emergency contact", notProvided(e.nextOfKin.name)], ["Direct reports", String(reports.direct)],
    ["Time in current position", formatDuration(timeInCurrentPosition(e))], ["Work email", notProvided(contacts?.work?.email)], ["Personal mobile", notProvided(contacts?.personal?.mobile ?? e.phone)],
    ["Employment contract", notProvided(employment?.employmentContract ?? e.type)], ["Start date", providedDate(e.startDate)], ["Work phone", notProvided(contacts?.work?.phone)],
    ["Emergency mobile", notProvided(e.nextOfKin.phone)],
  ]} />;
  if (section === "Basic Info") return <ProfileFacts title="Basic Info" rows={[
    ["Work email", notProvided(contacts?.work?.email)], ["First name", notProvided(names?.firstName)], ["Last name", notProvided(names?.lastName)],
    ["Full name", notProvided(names?.fullName ?? e.name)], ["Display name", notProvided(names?.displayName ?? e.name)], ["Middle name", notProvided(names?.middleName)],
  ]} />;
  if (section === "Personal") return <ProfileFacts title="Personal" rows={[
    ["Disability", notProvided(profile?.personal?.disabilityStatus)], ["Pronouns", notProvided(profile?.personal?.pronouns)], ["Veteran status", notProvided(profile?.personal?.veteranStatus)],
    ["Prefix", notProvided(names?.prefix)], ["Birthday", providedDate(e.birthDate)], ["Nationality", notProvided(e.nationality)],
  ]} />;
  if (section === "Personal contact details") return <ProfileFacts title="Personal contact details" rows={[
    ["Personal email", notProvided(contacts?.personal?.email)], ["Personal mobile", notProvided(contacts?.personal?.mobile ?? e.phone)], ["Personal phone", notProvided(contacts?.personal?.phone)],
    ["Personal Skype", notProvided(contacts?.personal?.skype)],
  ]} />;
  if (section === "Identification") return <ProfileFacts title="Identification" rows={[
    ["National ID", notProvided(profile?.identification?.nationalId)], ["Passport", notProvided(profile?.identification?.passport)],
    ["Social security", notProvided(profile?.identification?.socialSecurity)], ["Tax ID", notProvided(e.taxId)],
  ]} />;
  if (section === "Work") return <>
    <ProfileFacts title="Work" rows={[
      ["Employee ID", e.id], ["Original start", providedDate(originalStart)], ["Tenure", formatDuration(tenure(e))],
      ["Manager ID", notProvided(e.managerId)], ["Manager name", notProvided(manager?.name)], ["Direct reports", String(reports.direct)],
      ["HRBP", notProvided(hrbp ? `${hrbp.name} (${hrbp.id})` : undefined)], ["Accumulated tenure", formatDuration(accumulatedService(e))],
      ["Second-level manager", notProvided(secondManager?.name)], ["Direct + indirect reports", String(reports.total)],
      ["Functional head", notProvided(functionalHead?.name)], ["Work anniversary", providedDate(nextWorkAnniversary(e))], ["Org joining date", providedDate(e.serviceDate)],
      ["Current position since", providedDate(currentPositionStart(e))],
    ]} />
    <section className="profile-history"><h2>Work history</h2><WorkHistory employee={e} /></section>
  </>;
  if (section === "Work contact details") return <ProfileFacts title="Work contact details" rows={[
    ["Work mobile", notProvided(contacts?.work?.mobile)], ["Work phone", notProvided(contacts?.work?.phone)], ["Skype", notProvided(contacts?.work?.skype)],
  ]} />;
  if (section === "Family Details") return <ProfileFacts title="Family Details" rows={[
    ["Sex", e.sex], ["Marital status", notProvided(family?.maritalStatus)], ["Dependants", notProvided(family?.dependants)],
    ["Spouse first name", notProvided(family?.spouse?.firstName)], ["Spouse last name", notProvided(family?.spouse?.lastName)],
    ["Spouse gender", notProvided(family?.spouse?.gender)], ["Spouse date of birth", providedDate(family?.spouse?.birthDate)],
  ]} />;
  if (section === "Financial") return <ProfileFacts title="Financial" rows={[
    ["Account name", notProvided(profile?.financial?.accountName)], ["Account type", notProvided(profile?.financial?.accountType)],
    ["Account category", notProvided(profile?.financial?.accountCategory)], ["National ID", notProvided(profile?.identification?.nationalId)],
    ["Bank name", notProvided(e.bank)], ["Account", e.account ? maskedAccount(state, e) : "Not provided"],
  ]} />;
  if (section === "Payroll") return <>
    <PayBreakdown employee={e} />
    <section className="profile-history"><h2>Salary history</h2><SalaryHistory employee={e} /></section>
  </>;
  if (section === "Employment") return <ProfileFacts title="Employment" rows={[
    ["Contract", notProvided(employment?.employmentContract ?? e.type)], ["Contract type", e.type], ["Salary pay type", notProvided(employment?.salaryPayType)],
    ["Calendar", notProvided(employment?.calendar)], ["FTE%", employment?.ftePercent === undefined ? "Not provided" : `${employment.ftePercent}%`],
    ["Weekly hours", notProvided(employment?.weeklyHours)], ["Full-time working pattern", notProvided(employment?.fullTimeWorkingPattern)],
    ["Personal working pattern", notProvided(employment?.personalWorkingPattern)], ["Actual working pattern", notProvided(employment?.actualWorkingPattern)],
    ["Hours in days not worked", notProvided(employment?.nonWorkingDayHours)], ["Reason", notProvided(employment?.reason)], ["Changed by", notProvided(employment?.changedBy)],
    ["Contract end", providedDate(employment?.contractEndDate)],
  ]} />;
  return null;
}

/** Joining, moves and pay changes, newest first. Built from the letters, so the two always agree. */
export function Timeline({ employee: e, own }: { employee: Employee; own?: boolean }) {
  const { state } = useStore();
  const pay = own || may(state, "See pay");
  const letters = lettersFor(state, e).filter((l) => l.kind !== "Employment" && (pay || !l.hasPay));
  return <ul className="timeline">{letters.map((l) => <li key={l.id}><b>{l.title}</b><p>{l.body.slice(0, 2).join(" ")}</p><small>{showDate(l.date)}</small></li>)}<li><b>Joined {COMPANY}</b><small>{showDate(e.startDate)}</small></li></ul>;
}
