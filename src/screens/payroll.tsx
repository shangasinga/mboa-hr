import { useMemo, useState } from "react";
import { PERIOD } from "../data/dates";
import { totalSalary } from "../data/types";
import { isHeld, payrollChecks, totals, type Check, type PayLine } from "../state/payrun";
import { may } from "../state/permissions";
import { useStore } from "../state/store";
import { Badge, ConfirmButton, DataTable, Drawer, Field, Notice, Page, count, go, money, moneyShort, useToast } from "../ui/kit";
import { MonthStrip } from "./home";
import { PayTrace } from "./payslips";

export function Payroll() {
  const { state, dispatch, org } = useStore();
  const toast = useToast();
  const { run } = state;
  const [openCheck, setOpenCheck] = useState<Check | null>(null);
  const [trace, setTrace] = useState<PayLine | null>(null);
  const [query, setQuery] = useState("");
  const [back, setBack] = useState("");
  const checks = useMemo(() => payrollChecks(run.lines), [run.lines]);
  const current = useMemo(() => totals(run.lines), [run.lines]);
  const previousRun = state.runHistory.filter((item) => item.period.key === "2026-11").at(-1);
  const previous = useMemo(() => totals(previousRun?.lines ?? []), [previousRun]);
  const rows = useMemo(() => {
    const words = query.toLowerCase().trim();
    return words ? run.lines.filter((line) => `${line.employee.name} ${line.employee.id}`.toLowerCase().includes(words)) : run.lines;
  }, [run.lines, query]);
  const prepare = may(state, "Prepare payroll");
  const finance = may(state, "Approve payroll as finance");
  const ceo = may(state, "Approve payroll as CEO");
  const undecided = checks.filter((check) => check.mustDecide && !run.reasons[check.id]);
  const change = (now: number, then: number) => then ? `${((now - then) / then * 100).toFixed(1)}% on previous run` : "No comparison";

  if (run.status === "Draft") return (
    <Page title="Payroll" intro={PERIOD.label}><MonthStrip />
      {state.runError && <Notice tone="alert">{state.runError}</Notice>}
      {!state.inputConfirmed ? <Notice tone="alert"><b>Monthly inputs are not confirmed.</b> Review the adjustments and explicitly confirm the complete set. <a href="#inputs">Go to monthly inputs</a></Notice>
        : <section><h2>Ready to calculate version {run.version}</h2><p>Salary components, monthly exceptions, approved leave and opening year-to-date records will be captured in an immutable run snapshot.</p><button disabled={!prepare} onClick={() => { dispatch({ type: "calculate" }); toast("Payroll calculated"); }}>Calculate {PERIOD.label}</button>{!prepare && <p>Only an authorised payroll preparer can calculate.</p>}</section>}
    </Page>
  );

  return (
    <Page title="Payroll" intro={`${PERIOD.label}, version ${run.version}. ${run.status}.`} actions={<>
      {run.status === "Calculated" && prepare && <button disabled={undecided.length > 0} onClick={() => { dispatch({ type: "submitRun" }); toast("Sent to Finance for the first approval"); }}>Send to Finance</button>}
      {run.status === "Approved" && prepare && <ConfirmButton question="A locked payroll can't be edited. Later changes need a correction or a supplementary run." yes="Lock payroll" onConfirm={() => { dispatch({ type: "lockRun" }); toast("Payroll locked"); go("files"); }}>Lock payroll</ConfirmButton>}
      {run.status === "Locked" && <><a className="button" href="#files">Payment files</a>{prepare && <><button className="quiet" onClick={() => dispatch({ type: "createCorrection", supplementary: false })}>Create correction</button><button className="quiet" onClick={() => dispatch({ type: "createCorrection", supplementary: true })}>Create supplementary run</button></>}</>}
    </>}>
      <MonthStrip />
      {state.runError && <Notice tone="alert">{state.runError}</Notice>}
      {run.sentBack && <Notice tone="alert"><b>Sent back:</b> {run.sentBack}</Notice>}
      {run.status === "Calculated" && undecided.length > 0 && <Notice tone="alert">Record a reviewed reason for every required exception before sending to Finance.</Notice>}
      {["Waiting for Finance", "Waiting for CEO"].includes(run.status) && <section className="decide"><h2>{run.status === "Waiting for Finance" ? "Finance approval" : "CEO approval"}</h2>
        <p>Prepared by {org.get(run.preparedBy)?.name ?? run.preparedBy}. {run.financeApprovedBy && <>Finance approved by {org.get(run.financeApprovedBy)?.name ?? run.financeApprovedBy}.</>} {run.reasons.minimum && <>Minimum-wage exception: <b>{run.reasons.minimum}</b>.</>}</p>
        {((run.status === "Waiting for Finance" && finance) || (run.status === "Waiting for CEO" && ceo)) ? <>
          <Field label="To send it back, say what must change"><input id="send-back" value={back} onChange={(event) => setBack(event.target.value)} /></Field>
          <div className="actions"><button className="quiet" disabled={!back.trim()} onClick={() => { dispatch({ type: "sendBack", reason: back.trim() }); setBack(""); }}>Send back</button><button onClick={() => { dispatch({ type: run.status === "Waiting for Finance" ? "approveFinance" : "approveCeo" }); toast(run.status === "Waiting for Finance" ? "Finance approved; sent to CEO" : "CEO final approval recorded"); }}>Approve {money(current.bank)}</button></div>
        </> : <Notice>Waiting for the authorised {run.status === "Waiting for Finance" ? "Finance head" : "CEO"}. The preparer cannot approve.</Notice>}
      </section>}
      {run.status === "Approved" && <Notice>Both approvals are complete. HR can now lock this version.</Notice>}
      {run.status === "Locked" && <Notice><b>Immutable locked run.</b> A correction creates a new version with fresh Finance and CEO approval. A paid run requires a supplementary payment. Bank-only changes use a new payment batch.</Notice>}
      <dl className="facts">
        <div className="lead"><dt>To send to banks</dt><dd>{money(current.bank)}</dd><small>{moneyShort(current.held)} held or unverified</small></div>
        <div><dt>People</dt><dd>{count(current.people)}</dd><small>{count(previous.people)} in previous run</small></div>
        <div><dt>Gross pay</dt><dd>{moneyShort(current.gross)}</dd><small>{change(current.gross, previous.gross)}</small></div>
        <div><dt>Total company cost</dt><dd>{moneyShort(current.cost)}</dd><small>{change(current.cost, previous.cost)}</small></div>
      </dl>
      <section><h2>Check these before paying</h2><ul className="checks">{checks.map((check) => <li key={check.id} className={check.mustDecide && !run.reasons[check.id] ? "hot" : ""}><button onClick={() => setOpenCheck(check)}><b>{count(check.employees.length)}</b><span>{check.title}{run.reasons[check.id] && <small>Reason: {run.reasons[check.id]}</small>}</span></button></li>)}</ul></section>
      <section><h2>Everyone's pay</h2><div className="filters"><Field label="Search"><input id="pay-search" type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Name or ID" /></Field></div>
        <DataTable key={query} rows={rows} keyOf={(line) => line.employee.id} empty="No one matches." columns={[
          { head: "Employee", cell: (line) => <button className="link" onClick={() => setTrace(line)}><b>{line.employee.name}</b><small>{line.employee.id}</small></button> },
          { head: "Days", num: true, cell: (line) => `${line.daysPayable} of ${line.workingDays}` },
          { head: "Pay for days", num: true, cell: (line) => money(line.fixedPay) },
          { head: "Additions", num: true, cell: (line) => money(line.overtime + line.bonus + line.noticePay + line.accruedLeavePay + line.terminationCompensation) },
          { head: "Pension", num: true, cell: (line) => money(line.pension) }, { head: "PAYE", num: true, cell: (line) => money(line.paye) },
          { head: "PAYE YTD", num: true, cell: (line) => money(line.ytdAfter.paye) },
          { head: "Net pay", num: true, sort: (line) => line.net, cell: (line) => <b>{money(line.net)}</b> },
          { head: "Payment", cell: (line) => (isHeld(line.employee) ? <Badge tone="wait">On hold</Badge> : "Bank") },
        ]} /></section>
      {openCheck && <Drawer title={openCheck.title} onClose={() => setOpenCheck(null)}><p>{openCheck.why}</p>
        {openCheck.mustDecide && prepare && run.status === "Calculated" && <Field label="Reviewed reason, kept in the audit log"><input id={`reason-${openCheck.id}`} value={run.reasons[openCheck.id] ?? ""} onChange={(event) => dispatch({ type: "giveReason", check: openCheck.id, reason: event.target.value })} required /></Field>}
        <DataTable rows={openCheck.employees} keyOf={(employee) => employee.id} empty="" pageSize={12} columns={[{ head: "Employee", cell: (employee) => <a href={`#employee-${employee.id}`}><b>{employee.name}</b><small>{employee.id}</small></a> }, { head: "Monthly gross", num: true, cell: (employee) => money(totalSalary(employee.salary)) }]} />
      </Drawer>}
      {trace && <Drawer title={trace.employee.name} onClose={() => setTrace(null)}><PayTrace line={trace} /></Drawer>}
    </Page>
  );
}
