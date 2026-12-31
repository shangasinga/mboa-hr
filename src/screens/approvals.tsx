import { useMemo, useState } from "react";
import { showDate } from "../data/dates";
import { totalSalary } from "../data/types";
import { ngn } from "../payroll/money";
import { approverOf, canUpdateLine, employeeOf, whyNot, type Approval } from "../state/approvals";
import { canManageShift } from "../state/more-actions";
import { may } from "../state/permissions";
import { useStore } from "../state/store";
import { Badge, Notice, Page, money, plural } from "../ui/kit";
import { useVisibleEmployees } from "./employees";
import { Decide, approvalTone } from "./leave";

export function useInbox() {
  const { state, company } = useStore();
  const mine = state.approvals.filter((a) => (a.status === "Waiting" && !whyNot(a, state, company)) || canUpdateLine(a, state, company));
  const payroll = state.settings.modules.payroll && ((state.run.status === "Waiting for Finance" && may(state, "Approve payroll as finance")) || (state.run.status === "Waiting for CEO" && may(state, "Approve payroll as CEO")));
  const performance = state.settings.modules.performance && !state.cycle.closed ? state.reviews.filter((review) => review.stage === "Manager review" && review.selfSubmittedAt && state.employees.find((employee) => employee.id === review.employeeId)?.managerId === state.user.employeeId).length : 0;
  const goals = state.settings.modules.performance ? Object.entries(state.goalPlans).filter(([id, plan]) => plan.status === "Waiting for manager" && state.employees.find((employee) => employee.id === id)?.managerId === state.user.employeeId).length : 0;
  const swaps = state.settings.modules.shifts ? state.swaps.filter((swap) => { const shift = state.shifts.find((item) => item.id === swap.shiftId); return swap.status === "Waiting for manager" && shift && canManageShift(state, shift) && ![swap.employeeId, swap.withEmployeeId].includes(state.user.employeeId); }).length : 0;
  return { mine, payroll, performance, goals, swaps, total: mine.length + (payroll ? 1 : 0) + performance + goals + swaps };
}

/** Each step with the person it belongs to today, and whom they stand in for. */
function Steps({ approval: a }: { approval: Approval }) {
  const { org, company } = useStore();
  const hrbp = org.get(org.get(employeeOf(a))?.hrbpId)?.name;
  const open = a.status === "Waiting" || a.status === "To update";
  return <ol className="steps">
    {a.steps.map((s, i) => { const now = !s.by && open ? approverOf(a, s, company) : null; return <li key={i} className={s.by ? "done" : ""}><b>{s.role}</b><small>{s.by ?? (!open ? "Not needed" : now ? `${now.person.name}${now.standsInFor ? `, standing in for ${now.standsInFor.name}` : ""}` : "Waiting")}</small></li>; })}
    {a.body.kind === "transfer" && <li className={a.updatedBy ? "done" : ""}><b>HR updates the reporting line</b><small>{a.updatedBy ?? (open ? hrbp ?? "HR manager" : "Not needed")}</small></li>}
  </ol>;
}

function useDetails() {
  const { state, employeeById, org } = useStore();
  return (a: Approval): { title: string; lines: string[]; warn?: string; link?: string } => {
    const b = a.body;
    const w = employeeById.get(employeeOf(a) ?? "");
    if (b.kind === "leave") {
      const p = state.leavePolicies.find((x) => x.id === b.request.policy)!;
      return { title: `${p.name}: ${w?.name}`, link: w?.id, lines: [`${showDate(b.request.from)} to ${showDate(b.request.to)}, ${b.request.half ? `half a day, ${b.request.half.toLowerCase()}` : plural(b.request.days, `${p.unit} day`)}`, `${w?.role}, ${w?.department}, ${w?.site}`], warn: p.document && !b.request.hasDocument ? `${p.document} is missing` : undefined };
    }
    if (b.kind === "transfer") return { title: `Transfer: ${w?.name}`, link: w?.id, lines: [`${b.move.department}, ${b.move.site}, from ${showDate(b.effective)}`, `As ${b.move.role}, reporting to ${org.get(b.move.managerId)?.name}`, `Now ${w?.role} in ${w?.department}. Reason: ${b.reason}`] };
    if (b.kind === "pay") {
      const from = totalSalary(b.from), to = totalSalary(b.to);
      return { title: `Pay change: ${w?.name}`, link: w?.id, lines: [`${money(from)} to ${money(to)} (${to >= from ? "+" : ""}${(((to - from) / from) * 100).toFixed(1)}%) from ${showDate(b.effective)}`, `${b.reason}. ${w?.role}, ${w?.site}`], warn: to < ngn(70_000) ? "Still below the full-time minimum-wage review threshold" : undefined };
    }
    if (b.kind === "exit") {
      const dues = b.exit.noticePay + b.exit.accruedLeavePay + b.exit.terminationCompensation - b.exit.outstandingAdvance;
      return { title: `Exit: ${w?.name}`, link: w?.id, lines: [`${b.reason}, last working day ${showDate(b.effective)}`, `${w?.role}, ${w?.department}, ${w?.site}`, ...(may(state, "See pay") ? [`Final dues besides days worked: ${money(dues)}`] : []), ...(b.exit.notes ? [b.exit.notes] : [])] };
    }
    return { title: "Yearly pay review", lines: [`${plural(b.raises.length, "employee")} from ${showDate(b.effective)}`, `Adds ${money(b.monthlyCost)} a month to pay`] };
  };
}

export function Approvals() {
  const { state } = useStore();
  const details = useDetails();
  const { mine, payroll, performance, goals, swaps, total } = useInbox();
  const visible = useVisibleEmployees();
  const ids = useMemo(() => new Set(visible.map((e) => e.id)), [visible]);
  const pay = may(state, "See pay");
  const [tab, setTab] = useState("For you");
  const seen = state.approvals.filter((a) => { const id = employeeOf(a); return id ? ids.has(id) && (a.body.kind !== "pay" || pay) : may(state, "See company payroll"); });
  const rows = tab === "For you" ? mine : seen.filter((a) => ((tab === "All waiting") === (a.status === "Waiting" || a.status === "To update")));
  return (
    <Page title="Approvals" intro="Leave goes to the line manager in the org chart. A transfer needs both managers, then HR. An exit needs the line manager and the HR manager.">
      <div className="tabs" role="group" aria-label="Show approvals">{["For you", "All waiting", "Decided"].map((t) => <button key={t} aria-pressed={tab === t} onClick={() => setTab(t)}>{t}{t === "For you" && ` (${total})`}</button>)}</div>
      {tab === "For you" && payroll && <Notice tone="alert"><b>December payroll is waiting for you.</b> <a href="#payroll">Check and approve it</a></Notice>}
      {tab === "For you" && performance > 0 && <Notice tone="alert"><b>{plural(performance, "performance assessment")} awaiting your review.</b> <a href="#performance">Open yearly performance</a></Notice>}
      {tab === "For you" && goals > 0 && <Notice tone="alert"><b>{plural(goals, "goal plan")} to agree.</b> <a href="#performance">Open Yearly performance, then Goals</a></Notice>}
      {tab === "For you" && swaps > 0 && <Notice tone="alert"><b>{plural(swaps, "shift swap")} to decide.</b> <a href="#shifts">Open Shifts, then Swap requests</a></Notice>}
      {tab === "All waiting" && <p>When a line manager is on leave or absent, the request moves to the next manager up by itself.</p>}
      {!rows.length && !(tab === "For you" && total > 0) && <p className="empty">{tab === "For you" ? "Nothing is waiting for you. Change the person at the top of the page to see another inbox." : "Nothing here."}</p>}
      <ul className="inbox">{rows.map((a) => {
        const d = details(a);
        return <li key={a.id}>
          <div><h2>{d.link ? <a href={`#employee-${d.link}`}>{d.title}</a> : d.title}</h2>{d.lines.map((l) => <p key={l}>{l}</p>)}{d.warn && <p><span className="miss">{d.warn}</span></p>}<small>{a.id}, asked by {a.createdBy}</small></div>
          <Steps approval={a} />
          <div className="end">{a.status === "Waiting" || a.status === "To update" ? <Decide approval={a} /> : <><Badge tone={approvalTone(a)}>{a.status}</Badge>{a.reason && <small>{a.reason}</small>}</>}</div>
        </li>;
      })}</ul>
    </Page>
  );
}
