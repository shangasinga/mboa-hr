import { useMemo, useState } from "react";
import { leaveByType, monthlyMoves, type LeaveDay } from "../core/workforce";
import { TODAY, showDate, showMonth, workingDays } from "../data/dates";
import { DEPARTMENTS, SITES } from "../data/seed";
import type { LeaveId } from "../leave/policy";
import { toCsv } from "../payroll/inputs";
import { csvMoney } from "../payroll/money";
import { totals } from "../state/payrun";
import { may } from "../state/permissions";
import { useStore } from "../state/store";
import { saveFile } from "../ui/files";
import { DataTable, Field, Notice, Page, count, money, moneyShort, useToast } from "../ui/kit";
import { useVisibleEmployees } from "./employees";

const TYPES = ["Casual", "Contract", "Permanent"] as const;
const round = (n: number) => Math.round(n * 10) / 10;

function Export({ name, rows }: { name: string; rows: () => (string | number)[][] }) {
  const toast = useToast();
  return <button className="quiet" onClick={async () => toast(await saveFile(`${name}-${TODAY}.csv`, toCsv(rows()), { mime: "text/csv", sensitive: true }))}>Download CSV</button>;
}

export function Reports() {
  const { state } = useStore();
  const pay = may(state, "See company payroll") && state.settings.modules.payroll;
  const tabs = ["Headcount", "Turnover", "Leave and absence", ...(pay ? ["Payroll cost"] : [])];
  const [tab, setTab] = useState("Headcount");
  const [site, setSite] = useState("");
  const everyone = useVisibleEmployees();
  const people = useMemo(() => everyone.filter((e) => !site || e.site === site), [everyone, site]);
  return (
    <Page title="Reports" intro={`${tab === "Payroll cost" ? "Company cost from payroll records" : "People you can see"}, up to ${showDate(TODAY)}.`}>
      <div className="tabs" role="group" aria-label="Reports">{tabs.map((t) => <button key={t} aria-pressed={tab === t} onClick={() => setTab(t)}>{t}</button>)}</div>
      {tab !== "Payroll cost" && <div className="filters"><Field label="Site"><select id="report-site" value={site} onChange={(e) => setSite(e.target.value)}><option value="">All sites</option>{SITES.map((s) => <option key={s.name}>{s.name}</option>)}</select></Field></div>}
      {tab === "Headcount" && <Headcount people={people} />}
      {tab === "Turnover" && <Turnover people={people} />}
      {tab === "Leave and absence" && <Absence people={people} />}
      {tab === "Payroll cost" && pay && <PayrollCost />}
    </Page>
  );
}

type People = ReturnType<typeof useVisibleEmployees>;

function Headcount({ people }: { people: People }) {
  const active = people.filter((e) => e.status === "Active");
  const rows = DEPARTMENTS.map((name) => { const here = active.filter((e) => e.department === name); return { name, total: here.length, women: here.filter((e) => e.sex === "Woman").length, types: TYPES.map((t) => here.filter((e) => e.type === t).length) }; }).filter((r) => r.total);
  const share = (n: number) => (active.length ? `${Math.round((n / active.length) * 100)}%` : "0%");
  return <>
    <dl className="facts"><div className="hot"><dt>Active employees</dt><dd>{count(active.length)}</dd></div>{TYPES.map((t) => { const n = active.filter((e) => e.type === t).length; return <div key={t}><dt>{t}</dt><dd>{count(n)}</dd><small>{share(n)}</small></div>; })}<div><dt>Women</dt><dd>{share(active.filter((e) => e.sex === "Woman").length)}</dd></div></dl>
    <section><header className="panel-head"><h2>By department</h2><Export name="headcount" rows={() => [["department", "total", ...TYPES.map((t) => t.toLowerCase()), "women"], ...rows.map((r) => [r.name, r.total, ...r.types, r.women])]} /></header>
      <DataTable rows={rows} keyOf={(r) => r.name} empty="Nobody to show." columns={[{ head: "Department", sort: (r) => r.name, cell: (r) => <b>{r.name}</b> }, { head: "Total", num: true, sort: (r) => r.total, cell: (r) => <b>{count(r.total)}</b> }, ...TYPES.map((t, i) => ({ head: t as string, num: true, sort: (r: (typeof rows)[number]) => r.types[i], cell: (r: (typeof rows)[number]) => count(r.types[i]) })), { head: "Women", num: true, sort: (r) => r.women, cell: (r) => count(r.women) }]} /></section>
  </>;
}

function Turnover({ people }: { people: People }) {
  const rows = useMemo(() => monthlyMoves(people), [people]);
  const joined = rows.reduce((n, r) => n + r.joined, 0), left = rows.reduce((n, r) => n + r.left, 0);
  const average = rows.reduce((n, r) => n + (r.opening + r.closing) / 2, 0) / rows.length;
  const reasons = new Map<string, number>();
  for (const e of people) if (e.status === "Left" && e.exitDate! >= `${rows[0].month}-01`) reasons.set(e.exit?.reason ?? "Not recorded", (reasons.get(e.exit?.reason ?? "Not recorded") ?? 0) + 1);
  return <>
    <dl className="facts"><div><dt>Joined in 12 months</dt><dd>{count(joined)}</dd></div><div><dt>Left in 12 months</dt><dd>{count(left)}</dd></div><div className="hot"><dt>Turnover, 12 months</dt><dd>{average ? round((left / average) * 100) : 0}%</dd><small>Leavers over average headcount</small></div></dl>
    <Notice>The sample data only has leavers from December 2026, so earlier months show no turnover.</Notice>
    <section><header className="panel-head"><h2>Month by month</h2><Export name="turnover" rows={() => [["month", "opening", "joined", "left", "closing", "turnover_percent"], ...rows.map((r) => [r.month, r.opening, r.joined, r.left, r.closing, round(r.turnover)])]} /></header>
      <DataTable rows={[...rows].reverse()} keyOf={(r) => r.month} empty="" columns={[{ head: "Month", cell: (r) => <b>{showMonth(r.month)}</b> }, { head: "At the start", num: true, cell: (r) => count(r.opening) }, { head: "Joined", num: true, cell: (r) => count(r.joined) }, { head: "Left", num: true, cell: (r) => count(r.left) }, { head: "At the end", num: true, cell: (r) => count(r.closing) }, { head: "Turnover", num: true, cell: (r) => `${round(r.turnover)}%` }]} /></section>
    <section><h2>Why people left</h2><DataTable rows={[...reasons].sort((a, b) => b[1] - a[1])} keyOf={([r]) => r} empty="Nobody left in this period." columns={[{ head: "Reason", cell: ([r]) => r }, { head: "People", num: true, cell: ([, n]) => count(n) }]} /></section>
  </>;
}

function Absence({ people }: { people: People }) {
  const { state } = useStore();
  const year = TODAY.slice(0, 4);
  const uses = useMemo(() => {
    const out: LeaveDay[] = Object.entries(state.leaveTaken).flatMap(([employeeId, list]) => list.filter((u) => u.from.startsWith(year)).map((u) => ({ employeeId, policy: u.policy, days: u.days })));
    for (const a of state.approvals) if (a.body.kind === "leave" && a.status === "Approved" && a.body.request.from.startsWith(year) && a.body.request.from <= TODAY) out.push({ employeeId: a.body.request.employeeId, policy: a.body.request.policy, days: a.body.request.days });
    return out;
  }, [state.leaveTaken, state.approvals, year]);
  const active = people.filter((e) => e.status === "Active");
  const sickOf = (t: Partial<Record<LeaveId, number>>) => (t.sick ?? 0) + (t["extended-sick"] ?? 0);
  const rowOf = (name: string, group: People) => {
    const types = leaveByType(uses, new Set(group.map((e) => e.id)));
    const possible = group.reduce((n, e) => n + workingDays(e.startDate > `${year}-01-01` ? e.startDate : `${year}-01-01`, TODAY).length, 0);
    return { name, people: group.length, annual: types.annual ?? 0, sick: sickOf(types), other: Object.values(types).reduce((n, d) => n + d, 0) - (types.annual ?? 0) - sickOf(types), rate: possible ? (sickOf(types) / possible) * 100 : 0 };
  };
  const rows = DEPARTMENTS.map((d) => rowOf(d, active.filter((e) => e.department === d))).filter((r) => r.people);
  const all = rowOf("All", active), ids = new Set(people.map((e) => e.id));
  const missed = state.shifts.flatMap((s) => s.people.filter((p) => p.status === "Absent" && ids.has(p.employeeId)));
  return <>
    <dl className="facts"><div><dt>Annual leave days</dt><dd>{count(all.annual)}</dd></div><div><dt>Sick days</dt><dd>{count(all.sick)}</dd></div><div className="hot"><dt>Sickness rate</dt><dd>{all.rate.toFixed(2)}%</dd><small>Sick days over possible working days</small></div><div><dt>Shift absences</dt><dd>{count(missed.length)}</dd><small>{count(missed.filter((p) => p.coveredBy).length)} covered</small></div></dl>
    <section><header className="panel-head"><h2>{year} by department</h2><Export name="leave-and-absence" rows={() => [["department", "people", "annual_days", "sick_days", "other_days", "sickness_rate_percent"], ...rows.map((r) => [r.name, r.people, r.annual, r.sick, r.other, r.rate.toFixed(2)])]} /></header>
      <DataTable rows={rows} keyOf={(r) => r.name} empty="Nobody to show." columns={[{ head: "Department", sort: (r) => r.name, cell: (r) => <b>{r.name}</b> }, { head: "People", num: true, sort: (r) => r.people, cell: (r) => count(r.people) }, { head: "Annual", num: true, sort: (r) => r.annual, cell: (r) => count(r.annual) }, { head: "Sick", num: true, sort: (r) => r.sick, cell: (r) => count(r.sick) }, { head: "Other", num: true, sort: (r) => r.other, cell: (r) => count(r.other) }, { head: "Sickness rate", num: true, sort: (r) => r.rate, cell: (r) => `${r.rate.toFixed(2)}%` }]} /><p>Maternity days are calendar days. All other leave is counted in working days.</p></section>
  </>;
}

function PayrollCost() {
  const { state } = useStore();
  const [selected, setSelected] = useState("");
  const runs = [state.run, ...state.runHistory].filter((run) => run.lines.length);
  const run = runs.find((candidate) => candidate.id === selected) ?? runs[0];
  if (!run) return <Notice>No payroll snapshot is available.</Notice>;
  const bySite = SITES.map((s) => ({ name: s.name, ...totals(run.lines.filter((line) => line.employee.site === s.name)) }));
  const byType = TYPES.map((t) => ({ name: t as string, ...totals(run.lines.filter((line) => line.employee.type === t)) }));
  const top = Math.max(1, ...bySite.map((row) => row.cost), ...byType.map((row) => row.cost));
  const additions = run.inputs.reduce((total, row) => total + row.overtimeOnPayroll + row.overtimeInCash + row.bonus, 0);
  const bars = (rows: typeof bySite) => <ul className="bars wide">{rows.map((row) => <li key={row.name}><span>{row.name}<small>{count(row.people)} people</small></span><i style={{ width: `${(row.cost / top) * 100}%` }} /><b>{moneyShort(row.cost)}</b></li>)}</ul>;
  return <>
    <div className="actions report-run"><Field label="Payroll run"><select id="report-run" value={run.id} onChange={(event) => setSelected(event.target.value)}>{runs.map((candidate) => <option key={candidate.id} value={candidate.id}>{candidate.period.label}, version {candidate.version}, {candidate.status}</option>)}</select></Field>
      <Export name={`payroll-cost-${run.period.key}-v${run.version}`} rows={() => [["group", "name", "people", "gross", "net", "company_cost"], ...[["site", bySite], ["type", byType]].flatMap(([group, rows]) => (rows as typeof bySite).map((r) => [group as string, r.name, r.people, csvMoney(r.gross), csvMoney(r.net), csvMoney(r.cost)]))]} /></div>
    <div className="split"><section><h2>Cost by site</h2>{bars(bySite)}</section><section><h2>Cost by employee type</h2>{bars(byType)}</section></div>
    <dl className="facts"><div><dt>Total company cost</dt><dd>{moneyShort(bySite.reduce((n, r) => n + r.cost, 0))}</dd><small>Pay, pension, NSITF and ITF</small></div><div><dt>Overtime and bonus</dt><dd>{money(additions)}</dd></div></dl>
  </>;
}
