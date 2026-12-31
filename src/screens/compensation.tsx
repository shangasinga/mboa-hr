import { useMemo, useState, type FormEvent } from "react";
import { showDate } from "../data/dates";
import { GRADES } from "../data/seed";
import { scaleSalary, totalSalary, type Employee, type Salary } from "../data/types";
import { fromMajor, ngn, toMajor } from "../payroll/money";
import { RATINGS } from "../performance/score";
import { useStore } from "../state/store";
import { may } from "../state/permissions";
import { Badge, DataTable, Drawer, Field, Notice, Page, count, money, moneyShort, plural, useToast } from "../ui/kit";
import { approvalTone } from "./leave";
import type { ApprovalBody } from "../state/approvals";

const majorSalary = (salary: Salary) => ({ basic: String(toMajor(salary.basic)), housing: String(toMajor(salary.housing)), transport: String(toMajor(salary.transport)), other: String(toMajor(salary.other)) });

export function PayChangeForm({ employee, onClose }: { employee: Employee; onClose: () => void }) {
  const { state, dispatch } = useStore();
  const toast = useToast();
  const closed = ["Approved", "Locked"].includes(state.run.status);
  const [values, setValues] = useState(majorSalary(employee.salary));
  const grade = GRADES.find((candidate) => candidate.name === employee.grade)!;
  const salary: Salary = { basic: fromMajor(Number(values.basic)), housing: fromMajor(Number(values.housing)), transport: fromMajor(Number(values.transport)), other: fromMajor(Number(values.other)) };
  const valid = Object.values(values).every((value) => Number.isFinite(Number(value)) && Number(value) >= 0) && totalSalary(salary) > 0;
  const total = totalSalary(salary);
  const waiting = state.approvals.some((approval) => approval.status === "Waiting" && ((approval.body.kind === "pay" && approval.body.employeeId === employee.id) || (approval.body.kind === "payReview" && approval.body.raises.some((raise) => raise.employeeId === employee.id))));
  const send = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>;
    dispatch({ type: "ask", body: { kind: "pay", employeeId: employee.id, from: employee.salary, to: salary, effective: form.effective, reason: form.reason } });
    toast("Sent to Finance, then the CEO"); onClose();
  };
  const field = (key: keyof Salary, label: string) => <Field label={`${label} (₦)`}><input id={`pay-${key}`} type="number" min="0" step="0.01" value={values[key]} onChange={(event) => setValues({ ...values, [key]: event.target.value })} required /></Field>;
  return (
    <Drawer title={`Change pay: ${employee.name}`} onClose={onClose}><form onSubmit={send}>
      <p>Current gross {money(totalSalary(employee.salary))}, grade {employee.grade}. Statutory bases are calculated from the components below.</p>
      {waiting && <Notice tone="alert">A pay change is already waiting. Decide that one first.</Notice>}
      {employee.nextPay && <Notice tone="alert">{money(totalSalary(employee.nextPay.salary))} is already approved from {showDate(employee.nextPay.from)}.</Notice>}
      <div className="two">{field("basic", "Basic")}{field("housing", "Housing")}{field("transport", "Transport")}{field("other", "Other")}</div>
      <p><b>New gross: {money(total)}</b></p>
      <div className="two"><Field label="Starts"><select id="pay-effective" name="effective" defaultValue="2027-01-01">{!closed && <option value="2026-12-01">1 December 2026</option>}<option value="2027-01-01">1 January 2027</option><option value="2027-02-01">1 February 2027</option></select></Field><Field label="Reason"><select id="pay-reason" name="reason">{["Promotion", "Correction", "Market adjustment", "Minimum wage adjustment", "New duties", "Demotion"].map((reason) => <option key={reason}>{reason}</option>)}</select></Field></div>
      {valid && (total < grade.min || total > grade.max) && <Notice>Outside grade {grade.name}: {money(grade.min)} to {money(grade.max)}.</Notice>}
      {valid && employee.basis === "Full-time" && total < ngn(70_000) && <Notice>Below the full-time minimum-wage review threshold.</Notice>}
      <button disabled={!valid || total === totalSalary(employee.salary) || waiting}>Send for approval</button>
    </form></Drawer>
  );
}

export function Compensation() {
  const { state, dispatch, employeeById } = useStore();
  const toast = useToast();
  const [tab, setTab] = useState<"Pay grades" | "Pay changes" | "Yearly review">("Pay grades");
  const [grade, setGrade] = useState("");
  const active = useMemo(() => state.employees.filter((employee) => employee.status === "Active"), [state.employees]);
  const low = active.filter((employee) => employee.basis === "Full-time" && totalSalary(employee.salary) < ngn(70_000));
  const gap = low.reduce((sum, employee) => sum + ngn(70_000) - totalSalary(employee.salary), 0);
  const outside = active.filter((employee) => { const current = GRADES.find((candidate) => candidate.name === employee.grade)!; const total = totalSalary(employee.salary); return total < current.min || total > current.max; });
  const changes = state.approvals.filter((approval) => approval.body.kind === "pay" || approval.body.kind === "payReview");
  return (
    <Page title="Compensation" intro="Component-based pay grades, individual changes and yearly review. Every change needs Finance and CEO approval.">
      <div className="tabs" role="group" aria-label="Compensation sections">{(["Pay grades", "Pay changes", "Yearly review"] as const).map((name) => <button key={name} aria-pressed={tab === name} onClick={() => setTab(name)}>{name}</button>)}</div>
      {tab === "Pay grades" && <>
        <dl className="facts"><div><dt>Monthly pay, all active staff</dt><dd>{moneyShort(active.reduce((sum, employee) => sum + totalSalary(employee.salary), 0))}</dd></div><div><dt>Full-time below review threshold</dt><dd>{count(low.length)}</dd></div><div className="hot"><dt>Monthly gap to threshold</dt><dd>{moneyShort(gap)}</dd><small>Before employer liabilities</small></div><div><dt>Outside their grade</dt><dd>{count(outside.length)}</dd></div></dl>
        <ul className="grades">{GRADES.map((current) => { const here = active.filter((employee) => employee.grade === current.name); const middle = [...here].sort((a, b) => totalSalary(a.salary) - totalSalary(b.salary))[Math.floor(here.length / 2)]; return <li key={current.name}><button aria-pressed={grade === current.name} onClick={() => setGrade(grade === current.name ? "" : current.name)}><b>{current.name}</b><span>{money(current.min)} to {money(current.max)}</span><small>{plural(here.length, "employee")}{middle && `, middle pay ${money(totalSalary(middle.salary))}`}</small></button></li>; })}</ul>
        <DataTable key={grade} rows={active.filter((employee) => !grade || employee.grade === grade)} keyOf={(employee) => employee.id} empty="Nobody in this grade." columns={[
          { head: "Employee", cell: (employee) => <a href={`#employee-${employee.id}`}><b>{employee.name}</b><small>{employee.id}, {employee.role}</small></a> }, { head: "Grade", cell: (employee) => employee.grade },
          { head: "Monthly gross", num: true, cell: (employee) => money(totalSalary(employee.salary)) }, { head: "Next change", cell: (employee) => (employee.nextPay ? `${money(totalSalary(employee.nextPay.salary))} from ${showDate(employee.nextPay.from)}` : "None") },
        ]} /></>}
      {tab === "Pay changes" && <><p>Open an <a href="#employees">employee's record</a> to propose a component-level change.</p><DataTable rows={changes} keyOf={(approval) => approval.id} empty="No pay changes yet." columns={[
        { head: "Change", cell: (approval) => (approval.body.kind === "pay" ? <a href={`#employee-${approval.body.employeeId}`}><b>{employeeById.get(approval.body.employeeId)?.name}</b><small>{approval.body.reason}</small></a> : <b>Yearly pay review</b>) },
        { head: "From", num: true, cell: (approval) => (approval.body.kind === "pay" ? money(totalSalary(approval.body.from)) : "") },
        { head: "To", num: true, cell: (approval) => (approval.body.kind === "pay" ? money(totalSalary(approval.body.to)) : approval.body.kind === "payReview" ? `+${money(approval.body.monthlyCost)}` : "") },
        { head: "Starts", cell: (approval) => (approval.body.kind === "leave" ? "" : showDate(approval.body.effective)) }, { head: "Status", cell: (approval) => <><Badge tone={approvalTone(approval)}>{approval.status}</Badge>{approval.reason && <small>{approval.reason}</small>}</> },
      ]} /></>}
      {tab === "Yearly review" && <YearlyReview onSend={(body) => { dispatch({ type: "ask", body }); toast("Sent to Finance, then the CEO"); setTab("Pay changes"); }} />}
    </Page>
  );
}

function YearlyReview({ onSend }: { onSend: (body: Extract<ApprovalBody, { kind: "payReview" }>) => void }) {
  const { state, employeeById } = useStore();
  const [percentages, setPercentages] = useState<Record<number, number>>({ 5: 12, 4: 9, 3: 6, 2: 2, 1: 0 });
  const separate = useMemo(() => new Set(state.approvals.flatMap((approval) => (approval.status === "Waiting" && approval.body.kind === "pay" ? [approval.body.employeeId] : []))), [state.approvals]);
  const raises = useMemo(() => state.reviews.flatMap((review) => {
    const employee = employeeById.get(review.employeeId); const percentage = review.rating ? percentages[review.rating] : 0;
    return employee?.status === "Active" && review.rating && percentage > 0 && !separate.has(employee.id) && !employee.nextPay ? [{ employee, rating: review.rating, to: scaleSalary(employee.salary, 1 + percentage / 100) }] : [];
  }), [state.reviews, employeeById, percentages, separate]);
  const cost = raises.reduce((sum, raise) => sum + totalSalary(raise.to) - totalSalary(raise.employee.salary), 0);
  const open = state.approvals.find((approval) => approval.body.kind === "payReview" && (approval.status === "Waiting" || approval.status === "Approved"));
  if (!state.cycle.closed) return <Notice tone="alert"><b>The {state.cycle.year} performance review is still open.</b> <a href="#performance">Go to performance</a></Notice>;
  if (open) return <Notice><b>The yearly pay review is {open.status.toLowerCase()}.</b></Notice>;
  return (
    <section><h2>Raise for each rating</h2><p>Every salary component changes by the same percentage. New pay starts on 1 January 2027.</p>
      <div className="filters">{[5, 4, 3, 2, 1].map((rating) => <Field key={rating} label={`${RATINGS[rating]} (%)`}><input id={`raise-${rating}`} type="number" min="0" max="50" step="0.5" value={percentages[rating]} onChange={(event) => setPercentages({ ...percentages, [rating]: Math.max(0, Number(event.target.value)) })} /></Field>)}</div>
      <dl className="facts"><div className="lead"><dt>Added to monthly pay</dt><dd>{money(cost)}</dd></div><div><dt>Employees</dt><dd>{count(raises.length)}</dd></div></dl>
      {may(state, "Propose pay changes") && <button disabled={!raises.length} onClick={() => onSend({ kind: "payReview", raises: raises.map((raise) => ({ employeeId: raise.employee.id, to: raise.to })), monthlyCost: cost, effective: "2027-01-01" })}>Send for approval</button>}
      <DataTable rows={raises} keyOf={(raise) => raise.employee.id} empty="Nobody gets a raise with these figures." columns={[{ head: "Employee", cell: (raise) => <><b>{raise.employee.name}</b><small>{raise.employee.id}</small></> }, { head: "Rating", cell: (raise) => RATINGS[raise.rating] }, { head: "Now", num: true, cell: (raise) => money(totalSalary(raise.employee.salary)) }, { head: "New pay", num: true, cell: (raise) => money(totalSalary(raise.to)) }]} />
    </section>
  );
}
