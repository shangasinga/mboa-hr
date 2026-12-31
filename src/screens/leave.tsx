import { useMemo, useState, type FormEvent } from "react";
import { PERIOD, TODAY, addDays, showDate } from "../data/dates";
import type { Employee } from "../data/types";
import { allowsHalfDay, balance, belowLaw, checkRequest, countDays, yearEnd, type LeaveId, type LeavePolicy } from "../leave/policy";
import { approverOf, canUpdateLine, canWithdraw, currentStep, employeeOf, leaveUses, managerOrNextUp, whyNot, type Approval } from "../state/approvals";
import { SeeAs } from "../auth/session";
import { may } from "../state/permissions";
import { useStore, type AppState } from "../state/store";
import { Badge, ConfirmButton, DataTable, Drawer, Field, Notice, Page, count, plural, useToast } from "../ui/kit";
import { useVisibleEmployees } from "./employees";
import { TimeCalendar } from "./time-calendar";

/** Days that arrive in a year from the year before. The sample starts with nothing carried into 2026. */
export function carriedInto(state: AppState, w: Employee, year: number): number {
  if (year !== 2027) return 0;
  const annual = state.leavePolicies.find((p) => p.id === "annual")!;
  return yearEnd(annual, balance(annual, w, 2026, leaveUses(state.approvals, state.leaveTaken, w.id))).moves;
}

const allowed = (p: LeavePolicy, w: Employee) => !p.onlyFor || p.onlyFor === w.sex;
export const approvalTone = (a: Approval) => (a.status === "Approved" ? "good" : a.status === "Waiting" || a.status === "To update" ? "wait" : "plain") as "good" | "wait" | "plain";

const CARD_ORDER: LeaveId[] = ["annual", "sick", "extended-sick", "paternity", "bereavement", "marriage", "maternity", "unpaid"];
const CARD_NAMES: Partial<Record<LeaveId, string>> = { annual: "Annual", sick: "Sick & wellbeing", "extended-sick": "Extended sick", paternity: "Paternity", bereavement: "Bereavement", marriage: "Wedding leave" };

/** One card per leave type, with the days left as the main figure. */
export function LeaveCards({ employee }: { employee: Employee }) {
  const { state } = useStore();
  const [year, setYear] = useState(Number(TODAY.slice(0, 4)));
  const canAsk = employee.status === "Active" && (employee.id === state.user.employeeId || may(state, "Request leave for an employee"));
  const [request, setRequest] = useState<LeaveId | null>(null);
  const uses = leaveUses(state.approvals, state.leaveTaken, employee.id);
  const policies = state.leavePolicies.filter((p) => allowed(p, employee)).sort((a, b) => CARD_ORDER.indexOf(a.id) - CARD_ORDER.indexOf(b.id));
  return (
    <section className="current-balance">
      <header className="page-head small"><h2>Current balance <span className="balance-year">{year}</span></h2><div className="tabs" role="group" aria-label="Leave year">{[2026, 2027].map((y) => <button key={y} aria-pressed={year === y} onClick={() => setYear(y)}>{y}</button>)}</div></header>
      <ul className="cards">{policies.map((p) => {
        const b = balance(p, employee, year, uses, p.id === "annual" ? carriedInto(state, employee, year) : 0, year === Number(TODAY.slice(0, 4)) ? TODAY : `${year}-01-01`);
        const total = b.entitlement + b.carriedIn;
        return <li className="balance-card" key={p.id}><h3>{CARD_NAMES[p.id] ?? p.name}</h3><p><b>{b.left}</b> of {total} {p.unit} days remaining</p><span className="track"><i style={{ width: `${total ? (b.left / total) * 100 : 0}%` }} /></span>
          <small>{[b.carriedIn > 0 && `${b.carriedIn} carried over`, `${b.used} used`, `${b.waiting} waiting`, p.pay === 0 ? "no pay" : p.pay < 1 && `${p.pay * 100}% pay`].filter(Boolean).join(", ")}{total === 0 && `. Starts after ${p.afterMonths} months of service`}</small>
          {canAsk && <div className="balance-actions"><button className="quiet" aria-label={`Request ${p.name.toLowerCase()}`} onClick={() => setRequest(p.id)}>Request</button></div>}</li>;
      })}</ul>
      {request && <LeaveForm employee={employee} policy={request} onClose={() => setRequest(null)} />}
    </section>
  );
}

export function LeaveForm({ employee, onClose, policy = "annual" }: { employee?: Employee; onClose: () => void; policy?: LeaveId }) {
  const { state, dispatch, company } = useStore();
  const toast = useToast();
  const visible = useVisibleEmployees();
  const [who, setWho] = useState<Employee | undefined>(employee);
  const [q, setQ] = useState("");
  const [id, setId] = useState<LeaveId>(policy);
  const [from, setFrom] = useState(addDays(TODAY, 11));
  const [lastDay, setTo] = useState(addDays(TODAY, 13));
  const [doc, setDoc] = useState(false);
  const [part, setPart] = useState<"Full day" | "Half day">("Full day");
  const [time, setTime] = useState<"Morning" | "Afternoon">("Morning");
  const holidays = state.settings.holidays.map((holiday) => holiday.date);
  const words = q.toLowerCase().trim();
  const found = words.length > 1 ? visible.filter((w) => w.status === "Active" && `${w.name} ${w.id}`.toLowerCase().includes(words)).slice(0, 6) : [];
  const p = state.leavePolicies.find((x) => x.id === id)!;
  const half = part === "Half day" && allowsHalfDay(p);
  const to = half ? from : lastDay;
  const year = Number(from.slice(0, 4)) || 2027;
  const uses = who ? leaveUses(state.approvals, state.leaveTaken, who.id) : [];
  const carried = who && id === "annual" ? carriedInto(state, who, year) : 0;
  const check = who ? checkRequest(p, who, from, to, doc, uses, carried, state.leavePolicies.find((x) => x.id === "sick"), half, undefined, holidays) : { stops: ["Choose an employee."], warns: [] };
  const overlap = who ? state.approvals.some((a) => a.body.kind === "leave" && a.body.request.employeeId === who.id && ["Waiting", "Approved"].includes(a.status) && a.body.request.from <= to && a.body.request.to >= from) : false;
  const stops = overlap ? [...check.stops, "This employee already has leave in these dates."] : check.stops;
  const away = who ? new Set(state.approvals.flatMap((a) => (a.body.kind === "leave" && a.status === "Approved" && a.body.request.from <= to && a.body.request.to >= from ? [a.body.request.employeeId] : []))) : new Set<string>();
  const sameTeam = who ? visible.filter((w) => away.has(w.id) && w.site === who.site && w.department === who.department).length : 0;
  const days = countDays(from, to, p.unit, holidays) * (half ? 0.5 : 1);
  const approver = who && managerOrNextUp(who.managerId, company);
  const send = (e: FormEvent) => {
    e.preventDefault();
    if (!who || stops.length) return;
    dispatch({ type: "ask", body: { kind: "leave", request: { employeeId: who.id, policy: id, from, to, days, hasDocument: doc, half: half ? time : undefined } } });
    toast(approver ? `Sent to ${approver.person.name}` : who.managerId ? "Sent. Nobody above is available today." : "Leave recorded");
    onClose();
  };
  return (
    <Drawer title="Request leave" onClose={onClose}>
      <form onSubmit={send}>
        {!employee && <><Field label="Employee"><input id="leave-employee" type="search" value={q} onChange={(e) => { setQ(e.target.value); setWho(undefined); }} placeholder="Name or ID" /></Field>
          {!who && <ul className="pick">{found.map((w) => <li key={w.id}><button type="button" className="quiet" onClick={() => { setWho(w); setQ(`${w.name} (${w.id})`); }}>{w.name}<small>{w.id}, {w.department}</small></button></li>)}</ul>}</>}
        <Field label="Type of leave"><select id="leave-type" value={id} onChange={(e) => setId(e.target.value as LeaveId)}>{state.leavePolicies.filter((x) => !who || allowed(x, who)).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>
        {allowsHalfDay(p) && <fieldset><legend>How much of the day?</legend><div className="ticks">{(["Full day", "Half day"] as const).map((x) => <label className="tick" key={x}><input id={`leave-${x[0].toLowerCase()}`} name="leave-part" type="radio" checked={part === x} onChange={() => setPart(x)} /> {x}</label>)}</div>
          {half && <div className="ticks">{(["Morning", "Afternoon"] as const).map((x) => <label className="tick" key={x}><input id={`leave-${x.toLowerCase()}`} name="leave-time" type="radio" checked={time === x} onChange={() => setTime(x)} /> {x}</label>)}</div>}</fieldset>}
        <div className="two"><Field label={half ? "Day" : "First day"}><input id="leave-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} required /></Field>{!half && <Field label="Last day"><input id="leave-to" type="date" value={lastDay} onChange={(e) => setTo(e.target.value)} required /></Field>}</div>
        {p.document && <label className="tick"><input id="leave-doc" type="checkbox" checked={doc} onChange={(e) => setDoc(e.target.checked)} /> {p.document} received</label>}
        {who && <Notice><b>{half ? `Half a day, ${time.toLowerCase()}` : plural(days, `${p.unit} day`)}</b>, {p.pay === 1 ? "full pay" : p.pay ? `${p.pay * 100}% pay` : "no pay"}. {balance(p, who, year, uses, carried, from).left} left in {year} before this request.</Notice>}
        {stops.map((s) => <Notice key={s} tone="alert">{s}</Notice>)}
        {check.warns.map((s) => <Notice key={s}>{s}</Notice>)}
        {sameTeam > 0 && <Notice>{plural(sameTeam, "person", "people")} in {who?.department} at this site will also be away.</Notice>}
        {approver && <Notice>{approver.person.name} will decide{approver.standsInFor && `, because ${approver.standsInFor.name} is away today`}.</Notice>}
        {who && !who.managerId && <Notice>{who.name} has no manager, so this leave is recorded without approval.</Notice>}
        <button disabled={stops.length > 0}>Send request</button>
      </form>
    </Drawer>
  );
}

export function LeaveList({ rows, own }: { rows: Approval[]; own?: boolean }) {
  const { state, dispatch, employeeById, company } = useStore();
  const waitingFor = (a: Approval) => { const now = approverOf(a, currentStep(a)!, company); return now ? `With ${now.person.name}` : "Nobody above is available"; };
  const req = (a: Approval) => (a.body as Extract<Approval["body"], { kind: "leave" }>).request;
  return <DataTable rows={rows} keyOf={(a) => a.id} empty="No leave here."
    columns={[
      ...(own ? [] : [{ head: "Employee", cell: (a: Approval) => { const w = employeeById.get(req(a).employeeId)!; return <a href={`#employee-${w.id}`}><b>{w.name}</b><small>{w.department}, {w.site}</small></a>; } }]),
      { head: "Leave", cell: (a) => <>{state.leavePolicies.find((p) => p.id === req(a).policy)!.name}{!req(a).hasDocument && state.leavePolicies.find((p) => p.id === req(a).policy)!.document && <small className="miss">Document missing</small>}</> },
      { head: "From", cell: (a) => showDate(req(a).from) }, { head: "To", cell: (a) => showDate(req(a).to) }, { head: "Days", num: true, cell: (a) => <>{req(a).days}{req(a).half && <small>{req(a).half}</small>}</> },
      { head: "Status", cell: (a) => <><Badge tone={approvalTone(a)}>{a.status}</Badge>{a.status === "Waiting" && <small>{waitingFor(a)}</small>}{a.reason && <small>{a.reason}</small>}</> },
      ...(own ? [{ head: "", cell: (a: Approval) => a.status === "Waiting" && <button className="quiet" onClick={() => dispatch({ type: "withdraw", id: a.id })}>Withdraw</button> }] : []),
    ]} />;
}

export function UpcomingRequests({ rows }: { rows: Approval[] }) {
  const { state, employeeById, company } = useStore();
  const req = (a: Approval) => (a.body as Extract<Approval["body"], { kind: "leave" }>).request;
  const pending = rows.filter((a) => a.body.kind === "leave" && a.status === "Waiting").sort((a, b) => req(a).from.localeCompare(req(b).from) || req(a).employeeId.localeCompare(req(b).employeeId));
  const waitingFor = (a: Approval) => {
    const step = currentStep(a);
    const now = step ? approverOf(a, step, company) : null;
    return now ? <>{now.person.name}{now.standsInFor && <small>Standing in for {now.standsInFor.name}</small>}</> : "Nobody above is available";
  };
  return <DataTable rows={pending} keyOf={(a) => a.id} empty="No pending leave requests." columns={[
    { head: "Requester", cell: (a) => { const w = employeeById.get(req(a).employeeId)!; return <a href={`#employee-${w.id}`}><b>{w.name}</b><small>{w.department}, {w.site}</small></a>; } },
    { head: "Leave", cell: (a) => state.leavePolicies.find((p) => p.id === req(a).policy)?.name ?? req(a).policy },
    { head: "Dates", cell: (a) => <>{showDate(req(a).from)}{req(a).to !== req(a).from && <small>to {showDate(req(a).to)}</small>}</> },
    { head: "Days", num: true, cell: (a) => <>{req(a).days}{req(a).half && <small>{req(a).half}</small>}</> },
    { head: "Current approver", cell: waitingFor },
    { head: "Decision", cell: (a) => whyNot(a, state, company) ? <span aria-label="Not authorised to decide">—</span> : <Decide approval={a} /> },
  ]} />;
}

interface PastLeave { key: string; policy: LeaveId; from: string; to: string; days: number; half?: string; status: Approval["status"]; note?: string; approval?: Approval }

/** Requests made in the app, plus leave recorded before it. */
export function historyOf(state: AppState, employeeId: string): PastLeave[] {
  const asked = state.approvals.flatMap((a): PastLeave[] => (a.body.kind === "leave" && a.body.request.employeeId === employeeId ? [{ key: a.id, ...a.body.request, status: a.status, note: a.reason ?? (a.status === "Approved" ? a.steps.length ? `By ${a.steps.map((s) => s.by).join(", ")}` : "No approval needed" : undefined), approval: a }] : []));
  const before = (state.leaveTaken[employeeId] ?? []).map((u, i): PastLeave => ({ key: `${employeeId}-${i}`, policy: u.policy, from: u.from, to: u.to ?? u.from, days: u.days, status: "Approved" }));
  return [...asked, ...before].sort((a, b) => (a.from < b.from ? 1 : -1));
}

export function LeaveHistory({ employee, own }: { employee: Employee; own?: boolean }) {
  const { state, dispatch } = useStore();
  const toast = useToast();
  return <DataTable rows={historyOf(state, employee.id)} keyOf={(h) => h.key} empty="No leave taken yet." columns={[
    { head: "Leave", cell: (h) => <b>{state.leavePolicies.find((p) => p.id === h.policy)!.name}</b> }, { head: "From", cell: (h) => showDate(h.from) }, { head: "To", cell: (h) => showDate(h.to) }, { head: "Days", num: true, cell: (h) => <>{h.days}{h.half && <small>{h.half}</small>}</> },
    { head: "Status", cell: (h) => <><Badge tone={h.status === "Approved" ? "good" : h.status === "Waiting" ? "wait" : "plain"}>{h.status}</Badge>{h.note && <small>{h.note}</small>}</> },
    ...(own || may(state, "Request leave for an employee") ? [{ head: "", cell: (h: PastLeave) => h.approval && canWithdraw(h.approval, state) && (h.status === "Waiting"
      ? <button className="quiet" onClick={() => dispatch({ type: "withdraw", id: h.approval!.id })}>Withdraw</button>
      : <ConfirmButton className="quiet" question="Cancel this approved leave? The days go back to the balance." yes="Cancel leave" onConfirm={() => { dispatch({ type: "withdraw", id: h.approval!.id }); toast("Leave cancelled. The days are back in the balance."); }}>Cancel leave</ConfirmButton>) }] : []),
  ]} />;
}

/** A manager's direct reportees, sorted by what needs attention first. */
export function ReporteeLeave({ managerId }: { managerId: string }) {
  const { state, org } = useStore();
  const team = org.reports(managerId);
  const all = team.flatMap((e) => historyOf(state, e.id).map((h) => ({ ...h, e })));
  const groups: [string, typeof all, string][] = [
    ["Waiting for your decision", all.filter((h) => h.status === "Waiting"), "Nobody is waiting for you."],
    ["Away now", all.filter((h) => h.status === "Approved" && h.from <= TODAY && h.to >= TODAY), "Everyone is at work."],
    ["Coming up", all.filter((h) => h.status === "Approved" && h.from > TODAY), "No approved leave is coming."],
    ["Taken", all.filter((h) => h.status === "Approved" && h.to < TODAY), "No leave taken."],
    ["Rejected", all.filter((h) => h.status === "Rejected"), "Nothing was rejected."],
  ];
  const [open, setOpen] = useState(0);
  const [, rows, empty] = groups[open];
  return (
    <section><h2>My reportees' leave</h2>
      <div className="tabs" role="group" aria-label="Reportees' leave">{groups.map(([name, list], i) => <button key={name} aria-pressed={open === i} onClick={() => setOpen(i)}>{name} ({list.length})</button>)}</div>
      <DataTable key={open} rows={rows} keyOf={(h) => h.key} empty={empty} columns={[
        { head: "Employee", cell: (h) => <a href={`#employee-${h.e.id}`}><b>{h.e.name}</b><small>{h.e.role}</small></a> },
        { head: "Leave", cell: (h) => { const p = state.leavePolicies.find((x) => x.id === h.policy)!; return <>{p.name}{h.approval?.body.kind === "leave" && !h.approval.body.request.hasDocument && p.document && <small><span className="miss">{p.document} missing</span></small>}</>; } },
        { head: "Dates", cell: (h) => <>{showDate(h.from)}{h.to !== h.from && <small>to {showDate(h.to)}</small>}</> }, { head: "Days", num: true, cell: (h) => <>{h.days}{h.half && <small>{h.half}</small>}</> },
        { head: open === 0 ? "Decision" : "Note", cell: (h) => (open === 0 && h.approval ? <Decide approval={h.approval} /> : h.note ?? "") },
      ]} /></section>
  );
}

/** Approve in one click. Rejecting always needs a reason, which the employee sees. */
export function Decide({ approval: a }: { approval: Approval }) {
  const { state, dispatch, org, company } = useStore();
  const toast = useToast();
  const [reason, setReason] = useState<string | null>(null);
  if (a.status === "To update") {
    const e = org.get(employeeOf(a));
    if (canUpdateLine(a, state, company)) return <button onClick={() => { dispatch({ type: "updateLine", id: a.id }); toast(`${e?.name}'s reporting line is updated`); }}>Update reporting line</button>;
    return <span className="wait-for"><small>Waiting for {org.get(e?.hrbpId)?.name ?? "HR"} to update the reporting line</small><SeeAs id={e?.hrbpId} /></span>;
  }
  const no = whyNot(a, state, company);
  if (no) return <span className="wait-for"><small>{no}</small>{a.status === "Waiting" && no.startsWith("Waiting") && <SeeAs id={approverOf(a, currentStep(a)!, company)?.person.id} />}</span>;
  const send = (yes: boolean) => { dispatch({ type: "decide", id: a.id, yes, reason: yes ? undefined : reason!.trim() }); toast(yes ? "Approved" : "Rejected. The employee can see your reason."); };
  if (reason === null) return <span className="actions"><button className="quiet" onClick={() => setReason("")}>Reject</button><button onClick={() => send(true)}>Approve</button></span>;
  return <div className="why"><Field label="Reason for rejecting"><input id={`why-${a.id}`} autoFocus value={reason} onChange={(e) => setReason(e.target.value)} /></Field><span className="actions"><button className="quiet" onClick={() => setReason(null)}>Cancel</button><button disabled={!reason.trim()} onClick={() => send(false)}>Reject</button></span></div>;
}

export function Leave() {
  const { state, employeeById } = useStore();
  const [tab, setTab] = useState<"Calendar" | "Current balance" | "Upcoming requests" | "Policies" | "Year end">("Calendar");
  const [open, setOpen] = useState(false);
  const employees = useVisibleEmployees();
  const visible = useMemo(() => new Set(employees), [employees]);
  const items = state.approvals.filter((a) => a.body.kind === "leave" && visible.has(employeeById.get(a.body.request.employeeId)!));
  const dates = (a: Approval) => (a.body.kind === "leave" ? a.body.request : null)!;
  const away = items.filter((a) => a.status === "Approved" && dates(a).from <= TODAY && dates(a).to >= TODAY);
  const me = employeeById.get(state.user.employeeId)!;
  return (
    <Page title="Leave and calendar" intro="Who is away, requests waiting, leave policy and year end." actions={may(state, "Request leave for an employee") && <button onClick={() => setOpen(true)}>Request leave for an employee</button>}>
      <div className="tabs time-tabs" role="group" aria-label="Time sections">{(["Calendar", "Current balance", "Upcoming requests", "Policies", "Year end"] as const).map((t) => <button key={t} aria-pressed={tab === t} onClick={() => setTab(t)}>{t === "Current balance" ? "My balance" : t}</button>)}</div>
      {tab === "Calendar" && <>
        <dl className="facts"><div><dt>Away today</dt><dd>{away.length}</dd></div><div><dt>Waiting for approval</dt><dd>{items.filter((a) => a.status === "Waiting").length}</dd></div><div><dt>Approved and coming</dt><dd>{items.filter((a) => a.status === "Approved" && dates(a).from > TODAY).length}</dd></div></dl>
        <TimeCalendar employees={employees} />
      </>}
      {tab === "Current balance" && <LeaveCards employee={me} />}
      {tab === "Upcoming requests" && <section><h2>Upcoming requests</h2><UpcomingRequests rows={items} /><p>More decisions are in <a href="#approvals">Approvals</a>. Approved half-pay and unpaid leave lowers the next payroll by itself.</p></section>}
      {tab === "Policies" && <Policies />}
      {tab === "Year end" && <YearEnd employees={employees} />}
      {open && <LeaveForm onClose={() => setOpen(false)} />}
    </Page>
  );
}

function YearEnd({ employees }: { employees: Employee[] }) {
  const { state } = useStore();
  const annual = state.leavePolicies.find((p) => p.id === "annual")!;
  const rows = useMemo(() => employees.filter((w) => w.status === "Active").map((w) => { const b = balance(annual, w, 2026, leaveUses(state.approvals, state.leaveTaken, w.id)); return { w, b, ...yearEnd(annual, b), short: b.entitlement > 0 && b.used < 6 }; }).filter((r) => r.lost > 0 || r.moves > 0).sort((x, y) => y.lost - x.lost), [employees, annual, state.approvals, state.leaveTaken]);
  const sum = (f: (r: (typeof rows)[number]) => number) => rows.reduce((n, r) => n + f(r), 0);
  return (
    <section><h2>Unused annual leave on 31 December 2026</h2>
      <p>Up to {annual.carryOver} days move to 2027 and must be used by 31 March. Days above that are lost under this policy.</p>
      <dl className="facts"><div><dt>Days moving to 2027</dt><dd>{count(sum((r) => r.moves))}</dd></div><div className="hot"><dt>Days above the limit</dt><dd>{count(sum((r) => r.lost))}</dd></div><div><dt>Employees who took under 6 days</dt><dd>{count(rows.filter((r) => r.short).length)}</dd></div></dl>
      <Notice>The Labour Act gives at least 6 working days a year and limits how long they can be put off. Check with your specialist before cancelling any of those days.</Notice>
      <DataTable rows={rows} keyOf={(r) => r.w.id} empty="Nobody has unused days." columns={[
        { head: "Employee", cell: (r) => <a href={`#employee-${r.w.id}`}><b>{r.w.name}</b><small>{r.w.id}, {r.w.type}</small></a> }, { head: "Entitled", num: true, cell: (r) => r.b.entitlement }, { head: "Used", num: true, cell: (r) => <span className={r.short ? "miss" : ""}>{r.b.used}</span> }, { head: "Moves to 2027", num: true, cell: (r) => r.moves }, { head: "Above the limit", num: true, cell: (r) => r.lost },
      ]} /></section>
  );
}

function Policies() {
  const { state, dispatch } = useStore();
  const toast = useToast();
  const [edit, setEdit] = useState<LeavePolicy | null>(null);
  const change = may(state, "Change settings") && !["Approved", "Locked"].includes(state.run.status);
  const problem = edit && belowLaw(edit);
  const set = (part: Partial<LeavePolicy>) => setEdit((e) => e && { ...e, ...part });
  return (
    <section><h2>Leave policy</h2><p>The law sets the minimum for three types. Everything else is your company's choice, and the sample days are only a starting point.</p>
      <DataTable rows={state.leavePolicies} keyOf={(p) => p.id} empty="" columns={[
        { head: "Leave", cell: (p) => <b>{p.name}</b> },
        { head: "Casual", num: true, cell: (p) => p.days.Casual }, { head: "Contract", num: true, cell: (p) => p.days.Contract }, { head: "Permanent", num: true, cell: (p) => p.days.Permanent },
        { head: "Days are", cell: (p) => p.unit }, { head: "Pay", num: true, cell: (p) => `${p.pay * 100}%` }, { head: "After", cell: (p) => (p.afterMonths ? `${p.afterMonths} months` : "First day") }, { head: "Carry over", num: true, cell: (p) => p.carryOver || "None" },
        { head: "Set by", cell: (p) => (p.legalMinimum ? <>Law and company<small>At least {p.legalMinimum.days} days, {p.legalMinimum.pay * 100}% pay. {p.legalMinimum.source}</small></> : "Company") },
        ...(change ? [{ head: "", cell: (p: LeavePolicy) => <button className="quiet" onClick={() => setEdit(p)}>Edit</button> }] : []),
      ]} />
      {edit && <Drawer title={edit.name} onClose={() => setEdit(null)}><form onSubmit={(e) => { e.preventDefault(); if (problem) return; dispatch({ type: "savePolicy", policy: edit }); toast(`${edit.name} policy saved`); setEdit(null); }}>
        <div className="two">{(["Casual", "Contract", "Permanent"] as const).map((t) => <Field key={t} label={`Days for ${t.toLowerCase()} staff`}><input id={`policy-${t}`} type="number" min="0" max="365" value={edit.days[t]} onChange={(e) => set({ days: { ...edit.days, [t]: Number(e.target.value) } })} /></Field>)}
          <Field label="Pay during leave (%)"><input id="policy-pay" type="number" min="0" max="100" value={edit.pay * 100} onChange={(e) => set({ pay: Number(e.target.value) / 100 })} /></Field>
          <Field label="Starts after (months)"><input id="policy-after" type="number" min="0" max={edit.id === "annual" ? 12 : 60} value={edit.afterMonths} onChange={(e) => set({ afterMonths: Number(e.target.value) })} /></Field>
          <Field label="Days that can carry over"><input id="policy-carry" type="number" min="0" max="60" value={edit.carryOver} disabled={edit.id !== "annual"} onChange={(e) => set({ carryOver: Number(e.target.value) })} /></Field></div>
        {problem && <Notice tone="alert">{problem} Your policy can give more, not less.</Notice>}
        <Notice>This applies to every balance straight away. In the finished app, each change will have a start date. {PERIOD.label} payroll must be calculated again.</Notice>
        <button disabled={Boolean(problem)}>Save policy</button></form></Drawer>}
    </section>
  );
}
