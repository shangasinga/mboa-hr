import { count, Page, plural } from "../ui/kit";
import { may, seesOf } from "../state/permissions";
import { useStore } from "../state/store";
import { useInbox } from "./approvals";
import { useVisibleEmployees } from "./employees";
import { PERIOD, TODAY, daysBetween, showDate } from "../data/dates";
import { termsOverdue } from "../state/payrun";
import { recentHires, upcomingBirthdays } from "../core/home";
import { DEPARTMENTS, SITES } from "../data/seed";

const ORDER = ["Draft", "Calculated", "Waiting for Finance", "Waiting for CEO", "Approved", "Locked"];

export function useMonthSteps() {
  const { state, org } = useStore();
  const at = ORDER.indexOf(state.run.status);
  const locked = state.run.status === "Locked";
  const paid = state.run.paymentBatches.some((batch) => batch.status === "Paid");
  const done = [state.inputConfirmed, at >= 1, Boolean(state.run.financeApprovedBy), Boolean(state.run.ceoApprovedBy), locked, paid];
  const now = done.indexOf(false);
  const steps = [
    { name: "Inputs", route: "inputs", note: state.pending?.issues.length ? plural(state.pending.issues.length, "row") + " to fix" : state.inputConfirmed ? "Confirmed" : "Review and confirm" },
    { name: "Calculate", route: "payroll", note: at >= 1 ? "Done" : "After inputs" },
    { name: "Finance", route: "payroll", note: state.run.financeApprovedBy ? `Approved by ${org.get(state.run.financeApprovedBy)?.name ?? "Finance"}` : "First approval" },
    { name: "CEO", route: "payroll", note: state.run.ceoApprovedBy ? `Approved by ${org.get(state.run.ceoApprovedBy)?.name ?? "CEO"}` : "Final approval" },
    { name: "Lock", route: "payroll", note: locked ? "Locked" : "HR locks" },
    { name: "Pay", route: locked ? "files" : "payroll", note: paid ? "Paid and reconciled" : locked ? "Export and reconcile" : "After lock" },
  ];
  return steps.map((step, index) => ({ ...step, state: done[index] ? "done" : index === now ? "now" : "next" }));
}

export function MonthStrip() {
  return <ol className="strip" aria-label={`${PERIOD.label} payroll steps`}>{useMonthSteps().map((step) => <li key={step.name} className={step.state} aria-current={step.state === "now" ? "step" : undefined}><a href={`#${step.route}`}><strong>{step.name}</strong><span>{step.note}</span></a></li>)}</ol>;
}

export function Home() {
  const { state } = useStore();
  const inbox = useInbox();
  const people = useVisibleEmployees();
  const sees = seesOf(state);
  const active = people.filter((employee) => employee.status === "Active");
  const ids = new Set(people.map((employee) => employee.id));
  const away = state.approvals.filter((approval) => approval.body.kind === "leave" && approval.status === "Approved" && ids.has(approval.body.request.employeeId) && approval.body.request.from <= TODAY && approval.body.request.to >= TODAY).length;
  const hr = may(state, "See private details"), payroll = may(state, "See company payroll");
  const todo = [
    { n: inbox.total, text: "requests are waiting for you", route: "approvals" },
    { n: hr ? active.filter(termsOverdue).length : 0, text: "employees need written terms", route: "employees-terms" },
    { n: hr ? active.filter((employee) => employee.permitExpiry && daysBetween(TODAY, employee.permitExpiry) < 90).length : 0, text: "work permits expired or expire within 90 days", route: "employees-permits" },
    { n: hr ? state.possibleExits.filter((employee) => ids.has(employee.employeeId)).length : 0, text: "possible exits need review", route: "exits" },
  ].filter((item) => item.n);
  const birthdays = upcomingBirthdays(people, TODAY);
  const allHires = recentHires(people, TODAY, people.length);
  const hires = allHires.slice(0, 6);
  const byDepartment = DEPARTMENTS.map((department) => ({ department, count: active.filter((employee) => employee.department === department).length })).filter((item) => item.count).sort((a, b) => b.count - a.count);
  return (
    <Page title={`Welcome, ${state.user.name.split(" ")[0]}`} intro={`${state.settings.company.legalName} · ${sees === "Everyone below them" ? "Your teams" : sees === "Employees assigned to them" ? "People in your care" : "Company workspace"}`} actions={<a className="button" href="#employees">View people</a>}>
      <dl className="facts dashboard-kpis">
        <div className="hot"><dt>Active employees</dt><dd>{count(active.length)}</dd><small>Across {SITES.length} sites</small></div>
        <div><dt>Departments</dt><dd>{count(byDepartment.length)}</dd><small>Organisation-wide</small></div>
        <div><dt>On leave today</dt><dd>{count(away)}</dd><small>Approved leave</small></div>
        <div><dt>New hires in 90 days</dt><dd>{count(allHires.length)}</dd><small>Welcome your new colleagues</small></div>
      </dl>
      <div className="dashboard-grid">
        <section className="panel"><header className="panel-head"><div><h2>Needs attention</h2><p>Actions waiting for your role</p></div><span className="badge wait">{count(todo.reduce((sum, item) => sum + item.n, 0))}</span></header>{todo.length ? <ul className="todo">{todo.map((item) => <li key={item.text}><a href={`#${item.route}`}><b>{count(item.n)}</b><span>{item.text}</span></a></li>)}</ul> : <p className="empty">Nothing needs you right now.</p>}</section>
        <section className="panel"><header className="panel-head"><div><h2>Company information</h2><p>Legal entity and operating footprint</p></div></header><dl className="rows"><div><dt>Legal name</dt><dd>{state.settings.company.legalName}</dd></div><div><dt>Country</dt><dd>{state.settings.company.country}</dd></div><div><dt>Head office</dt><dd>{state.settings.company.address}</dd></div><div><dt>HR contact</dt><dd>{state.settings.company.hrEmail}</dd></div><div><dt>Sites</dt><dd>{SITES.map((site) => site.name).join(", ")}</dd></div></dl></section>
        <section className="panel"><header className="panel-head"><div><h2>Upcoming birthdays</h2><p>Celebrate colleagues in the next 45 days</p></div></header>{birthdays.length ? <ul className="people-list">{birthdays.map(({ employee, date, days }) => <li key={employee.id}><a href={`#employee-${employee.id}`}><span className="avatar" aria-hidden="true">{employee.name.split(" ").map((part) => part[0]).join("").slice(0, 2)}</span><span><b>{employee.name}</b><small>{employee.role}</small></span><span className="list-date">{days === 0 ? "Today" : days === 1 ? "Tomorrow" : `${days} days`}<small>{showDate(date)}</small></span></a></li>)}</ul> : <p className="empty">No birthdays in the next 45 days.</p>}</section>
        <section className="panel"><header className="panel-head"><div><h2>New hires</h2><p>People who joined in the last 90 days</p></div><a href="#employees-recent">View all</a></header>{hires.length ? <ul className="people-list">{hires.map((employee) => <li key={employee.id}><a href={`#employee-${employee.id}`}><span className="avatar" aria-hidden="true">{employee.name.split(" ").map((part) => part[0]).join("").slice(0, 2)}</span><span><b>{employee.name}</b><small>{employee.role} · {employee.department}</small></span><span className="list-date">{showDate(employee.startDate)}<small>{employee.site}</small></span></a></li>)}</ul> : <p className="empty">No recent hires to show.</p>}</section>
      </div>
      <section className="panel"><header className="panel-head"><div><h2>People by department</h2><p>Active workforce distribution</p></div></header><ul className="department-grid">{byDepartment.map((item) => <li key={item.department}><b>{count(item.count)}</b><span>{item.department}</span><i style={{ width: `${item.count / byDepartment[0].count * 100}%` }} /></li>)}</ul></section>
      {payroll && state.settings.modules.payroll && <section className="panel"><header className="panel-head"><div><h2>{PERIOD.label} payroll</h2><p>Monthly inputs, approvals, lock and payment</p></div><a href="#payroll">Open payroll</a></header><MonthStrip /></section>}
    </Page>
  );
}
