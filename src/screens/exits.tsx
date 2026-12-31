import { useState, type FormEvent } from "react";
import { HANDOVER, openHandover, suggestFinalPay } from "../core/final-pay";
import { PERIOD, TODAY, addDays, daysBetween, isDate, showDate } from "../data/dates";
import type { Employee, ExitRecord } from "../data/types";
import { fromMajor, toMajor } from "../payroll/money";
import { canSeePay, canSeePrivate } from "../state/access";
import { employeeOf, leaveUses } from "../state/approvals";
import { may } from "../state/permissions";
import { useStore } from "../state/store";
import { Badge, ConfirmButton, DataTable, Drawer, Field, Notice, Page, money, plural, useToast } from "../ui/kit";
import { useVisibleEmployees } from "./employees";
import { Decide, carriedInto } from "./leave";
import { PickEmployee } from "./settings/parts";

const REASONS: ExitRecord["reason"][] = ["Resignation", "Termination", "Dismissal", "Redundancy", "Retirement", "End of contract", "Death", "Other"];
const AMOUNTS = [["noticePay", "Notice pay"], ["accruedLeavePay", "Unused leave pay"], ["terminationCompensation", "Compensation"], ["outstandingAdvance", "Advance to recover"]] as const;
type AmountKey = (typeof AMOUNTS)[number][0];

export function ExitForm({ employee, lastDay = TODAY, onClose }: { employee: Employee; lastDay?: string; onClose: () => void }) {
  const { state, dispatch, org } = useStore();
  const toast = useToast();
  const [reason, setReason] = useState<ExitRecord["reason"]>("Resignation");
  const [noticeDate, setNoticeDate] = useState(lastDay < TODAY ? lastDay : TODAY);
  const [exitDate, setExitDate] = useState(lastDay);
  const [notes, setNotes] = useState("");
  const [edited, setEdited] = useState<Partial<Record<AmountKey, string>>>({});
  const seesPay = canSeePay(state, employee.id);
  const valid = isDate(exitDate) && isDate(noticeDate) && exitDate >= employee.startDate;
  const plan = valid ? suggestFinalPay({ employee, exitDate, noticeDate, reason, policy: state.leavePolicies.find((p) => p.id === "annual")!, uses: leaveUses(state.approvals, state.leaveTaken, employee.id), carriedIn: carriedInto(state, employee, Number(exitDate.slice(0, 4))) }) : null;
  const suggested: Record<AmountKey, number> = { noticePay: plan?.notice.amount ?? 0, accruedLeavePay: plan?.leave.amount ?? 0, terminationCompensation: 0, outstandingAdvance: 0 };
  const valueOf = (key: AmountKey) => edited[key] ?? String(toMajor(suggested[key]));
  const amounts = Object.fromEntries(AMOUNTS.map(([key]) => [key, fromMajor(Number(valueOf(key)))])) as Record<AmountKey, number>;
  const badAmount = AMOUNTS.some(([key]) => !valueOf(key).trim() || !(Number(valueOf(key)) >= 0 && Number(valueOf(key)) <= 1_000_000_000));
  const waiting = state.approvals.some((a) => a.body.kind === "exit" && a.status === "Waiting" && employeeOf(a) === employee.id);
  const team = org.reports(employee.id).length;
  const send = (event: FormEvent) => {
    event.preventDefault();
    if (!valid || badAmount) return;
    dispatch({ type: "ask", body: { kind: "exit", employeeId: employee.id, effective: exitDate, reason, exit: { reason, ...amounts, notes: notes.trim() } } });
    toast("Exit sent for approval");
    onClose();
  };
  return (
    <Drawer title={`Record exit: ${employee.name}`} onClose={onClose}>
      <form onSubmit={send}>
        {waiting && <Notice tone="alert">An exit for this employee is already waiting for approval.</Notice>}
        <div className="two">
          <Field label="Reason"><select id="exit-reason" value={reason} onChange={(e) => setReason(e.target.value as ExitRecord["reason"])}>{REASONS.map((r) => <option key={r} value={r}>{r === "Termination" ? "Termination by the company" : r === "Dismissal" ? "Dismissal for misconduct" : r}</option>)}</select></Field>
          <Field label="Notice given on"><input id="exit-notice-date" type="date" value={noticeDate} onChange={(e) => setNoticeDate(e.target.value)} required /></Field>
          <Field label="Last working day"><input id="exit-date" type="date" min={employee.startDate} value={exitDate} onChange={(e) => setExitDate(e.target.value)} required /></Field>
        </div>
        {plan && <Notice><b>Minimum notice: {plan.notice.label}.</b> {plan.notice.why} Leave earned this year: {plan.leave.earned} days{plan.leave.carried > 0 && `, carried over: ${plan.leave.carried}`}, used: {plan.leave.used}, to pay: {plan.leave.days}.</Notice>}
        {seesPay ? <fieldset className="profile-edit-group"><legend>Final pay, besides days worked</legend><div className="two">{AMOUNTS.map(([key, label]) => <Field key={key} label={`${label} (₦)`} hint={edited[key] !== undefined && Number(edited[key]) !== toMajor(suggested[key]) ? `Suggested: ${money(suggested[key])}` : key === "terminationCompensation" ? "Agreed case by case" : key === "outstandingAdvance" ? "Check the advance record" : "Suggested; you can change it"}><input id={`exit-${key}`} type="number" min="0" max="1000000000" step="0.01" value={valueOf(key)} onChange={(e) => setEdited({ ...edited, [key]: e.target.value })} required /></Field>)}</div>
          {Object.keys(edited).length > 0 && <button type="button" className="link" onClick={() => setEdited({})}>Use the suggested amounts</button>}</fieldset>
          : <Notice>Final pay is worked out from the record. HR checks it before approving.</Notice>}
        <Field label="Notes"><textarea id="exit-notes" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Circumstances and handover" /></Field>
        {team > 0 && <Notice tone="alert">{plural(team, "person", "people")} report to {employee.name}. They will move to {org.get(employee.managerId)?.name ?? "nobody"} on the last day.</Notice>}
        <Notice>The line manager and the HR manager must both agree. {exitDate > TODAY ? `${employee.name} keeps working and keeps access until ${showDate(exitDate)}.` : "Access stops as soon as the exit is approved."} Notice follows the Labour Act minimum; check the contract and confirm with your specialist.</Notice>
        <button disabled={!valid || badAmount || waiting}>Send for approval</button>
      </form>
    </Drawer>
  );
}

function Checklist({ employee, onClose }: { employee: Employee; onClose: () => void }) {
  const { state, dispatch } = useStore();
  const hr = may(state, "Add and edit employees"), manager = employee.managerId === state.user.employeeId, finance = may(state, "Release final pay");
  return <Drawer title={`Exit checklist: ${employee.name}`} onClose={onClose}>
    <p>Finance can release final pay once the required items are ticked.</p>
    <ul className="plain">{HANDOVER.map((item) => {
      const done = employee.handover?.[item.id];
      const mine = hr || (manager && (item.id === "work" || item.id === "property")) || (finance && item.id === "pay");
      return <li key={item.id}><label className="tick"><input id={`handover-${item.id}`} type="checkbox" disabled={!mine} checked={Boolean(done)} onChange={(e) => dispatch({ type: "handover", id: employee.id, item: item.id, done: e.target.checked })} /><span>{item.name}{!item.required && " (optional)"}<small>{done ? `${done.by}, ${showDate(done.on)}` : "Not done"}</small></span></label></li>;
    })}</ul>
  </Drawer>;
}

export function Exits() {
  const { state, dispatch, employeeById } = useStore();
  const toast = useToast();
  const people = useVisibleEmployees();
  const visible = new Set(people.map((e) => e.id));
  const hr = may(state, "Add and edit employees"), release = may(state, "Release final pay"), pay = may(state, "See pay"), privateDetails = canSeePrivate(state);
  const manager = people.some((e) => e.managerId === state.user.employeeId);
  const [picking, setPicking] = useState(false);
  const [leaver, setLeaver] = useState<{ employee: Employee; lastDay?: string } | null>(null);
  const [checking, setChecking] = useState("");
  const waiting = state.approvals.filter((a) => a.body.kind === "exit" && a.status === "Waiting" && visible.has(employeeOf(a)!));
  const possible = state.possibleExits.filter((e) => visible.has(e.employeeId));
  const leaving = people.filter((e) => e.nextExit).sort((a, b) => a.nextExit!.date.localeCompare(b.nextExit!.date));
  const left = people.filter((e) => e.status === "Left" && e.exitDate! >= PERIOD.start);
  const done = (e: Employee) => (e.handover ? `${HANDOVER.filter((item) => e.handover![item.id]).length} of ${HANDOVER.length}` : "");
  const person = (e: Employee) => <a href={`#employee-${e.id}`}><b>{e.name}</b><small>{e.id}, {e.site}</small></a>;
  const line = (id: string) => state.run.lines.find((l) => l.employee.id === id);
  const checked = employeeById.get(checking);
  return (
    <Page title="Exits" intro="From notice to final pay: approval, handover, access and payment." actions={(hr || manager) && <button onClick={() => setPicking(true)}>Record an exit</button>}>
      {waiting.length > 0 && <section><h2>Waiting for approval</h2><DataTable rows={waiting} keyOf={(a) => a.id} empty="" columns={[
        { head: "Employee", cell: (a) => person(employeeById.get(employeeOf(a)!)!) },
        { head: "Reason", cell: (a) => (a.body.kind === "exit" ? a.body.reason : "") },
        { head: "Last day", cell: (a) => (a.body.kind === "exit" ? showDate(a.body.effective) : "") },
        { head: "Decision", cell: (a) => <Decide approval={a} /> },
        { head: "", cell: (a) => a.createdById === state.user.employeeId && <button className="quiet" onClick={() => dispatch({ type: "withdraw", id: a.id })}>Withdraw</button> },
      ]} /></section>}
      {possible.length > 0 && <section><h2>May have left without notice</h2><p>These people missed three or more shifts in a row and nobody could reach them.</p><DataTable rows={possible} keyOf={(e) => e.employeeId} empty="" columns={[
        { head: "Employee", cell: (e) => person(employeeById.get(e.employeeId)!) },
        ...(privateDetails ? [{ head: "Phone", cell: (e: { employeeId: string }) => employeeById.get(e.employeeId)!.phone }] : []),
        { head: "Missed in a row", num: true, cell: (e) => `${e.days} shifts` }, { head: "Absent since", cell: (e) => showDate(e.since) },
        ...(hr ? [{ head: "Decision", cell: (e: { employeeId: string; since: string }) => <span className="actions"><button className="quiet" onClick={() => dispatch({ type: "stillWorking", id: e.employeeId })}>Still works here</button><button onClick={() => setLeaver({ employee: employeeById.get(e.employeeId)!, lastDay: addDays(e.since, -1) })}>Record exit</button></span> }] : []),
      ]} /></section>}
      {leaving.length > 0 && <section><h2>Leaving soon</h2><p>They keep working and keep access until the last day.</p><DataTable rows={leaving} keyOf={(e) => e.id} empty="" columns={[
        { head: "Employee", cell: person }, { head: "Reason", cell: (e) => e.nextExit!.exit.reason },
        { head: "Last day", cell: (e) => <>{showDate(e.nextExit!.date)}<small>In {plural(daysBetween(TODAY, e.nextExit!.date), "day")}</small></> },
        { head: "Checklist", cell: (e) => <button className="quiet" onClick={() => setChecking(e.id)}>{done(e)} done</button> },
        ...(hr ? [{ head: "", cell: (e: Employee) => <span className="actions">{may(state, "Approve exits") && <ConfirmButton className="quiet" question={`${e.name} stays. The planned exit is removed.`} yes="Cancel exit" onConfirm={() => dispatch({ type: "cancelExit", id: e.id })}>Cancel exit</ConfirmButton>}<ConfirmButton className="quiet" question="Simulate the last working day? Access stops, later shifts are freed and pay goes on hold." yes="Complete exit" onConfirm={() => { dispatch({ type: "completeExit", id: e.id }); toast("Exit completed"); }}>Complete (simulate)</ConfirmButton></span> }] : []),
      ]} /></section>}
      <section><h2>Left since {showDate(PERIOD.start)}</h2><p>Days worked are still owed. No penalty is taken for leaving without notice.</p>
        <DataTable rows={left} keyOf={(e) => e.id} empty="Nobody left this month." columns={[
          { head: "Employee", sort: (e) => e.name, cell: person },
          { head: "Last day", sort: (e) => e.exitDate ?? "", cell: (e) => showDate(e.exitDate) },
          { head: "Reason", sort: (e) => e.exit?.reason ?? "", cell: (e) => e.exit?.reason ?? "Not recorded" },
          { head: "Account", cell: (e) => { const user = state.users.find((u) => u.employeeId === e.id); return !user ? "No account" : <Badge tone={user.status === "Suspended" ? "good" : "alert"}>{user.status === "Suspended" ? "Access removed" : user.status}</Badge>; } },
          { head: "Checklist", cell: (e) => (e.handover ? <button className="quiet" onClick={() => setChecking(e.id)}>{done(e)} done</button> : "Recorded earlier") },
          ...(pay ? [{ head: "Final pay", num: true, cell: (e: Employee) => (e.exitDate! > PERIOD.end ? `In ${showDate(e.exitDate).slice(-8)} payroll` : line(e.id) ? money(line(e.id)!.bankTransfer) : "After payroll is calculated") }] : []),
          { head: "Payment", cell: (e) => (e.payOnHold ? <Badge tone="wait">On hold</Badge> : <Badge tone="good">Released</Badge>) },
          ...(release ? [{ head: "", cell: (e: Employee) => { const open = openHandover(e); return e.payOnHold && <><button className="quiet" disabled={!e.account || open.length > 0} onClick={() => { dispatch({ type: "releasePay", id: e.id }); toast("Released. It will be in the next bank file."); }}>Release pay</button>{(!e.account || open.length > 0) && <small>{!e.account ? "Bank details missing" : `Still open: ${open.join(", ").toLowerCase()}`}</small>}</>; } }] : []),
        ]} /></section>
      {picking && <Drawer title="Record an exit" onClose={() => setPicking(false)}><PickEmployee id="exit-search" label="Who is leaving?" onPick={(e) => { if (e) { setPicking(false); setLeaver({ employee: e }); } }} skip={(e) => !visible.has(e.id) || Boolean(e.nextExit) || e.id === state.user.employeeId || !(hr || e.managerId === state.user.employeeId)} /></Drawer>}
      {leaver && <ExitForm {...leaver} onClose={() => setLeaver(null)} />}
      {checked && <Checklist employee={checked} onClose={() => setChecking("")} />}
    </Page>
  );
}
