import { useState } from "react";
import type { Letter } from "../core/letters";
import { showDate } from "../data/dates";
import { DEPARTMENTS, SITES, SITE_LEADS } from "../data/seed";
import { Badge, DataTable, Field, Page, count } from "../ui/kit";
import { visibleLetters } from "../state/access";
import { useStore } from "../state/store";
import { useVisibleEmployees } from "./employees";
import { LetterView, WarningBadge } from "./letter-view";

export function Organisation() {
  const { org } = useStore();
  const employees = useVisibleEmployees().filter((w) => w.status === "Active");
  const sites = SITES.filter((s) => employees.some((w) => w.site === s.name));
  const n = (site: string, dept?: string) => employees.filter((w) => w.site === site && (!dept || w.department === dept)).length;
  return (
    <Page title="Departments" intro={`${count(employees.length)} active employees by department and site.`}>
      <div className="scroll"><table>
        <thead><tr><th>Department</th>{sites.map((s) => <th key={s.name} className="num">{s.name}</th>)}<th className="num">Total</th></tr></thead>
        <tbody>{DEPARTMENTS.map((d) => <tr key={d}><td><b>{d}</b></td>{sites.map((s) => <td key={s.name} className="num">{count(n(s.name, d))}</td>)}<td className="num"><b>{count(employees.filter((w) => w.department === d).length)}</b></td></tr>)}
          <tr><td><b>Total</b></td>{sites.map((s) => <td key={s.name} className="num"><b>{count(n(s.name))}</b></td>)}<td className="num"><b>{count(employees.length)}</b></td></tr></tbody>
      </table></div>
      <section><h2>Who leads each site</h2><dl className="rows">{sites.map((s) => <div key={s.name}><dt>{s.name}</dt><dd>{org.get(SITE_LEADS[s.name].plant)?.name}, plant manager. {org.get(SITE_LEADS[s.name].hrbp)?.name}, HR business partner</dd></div>)}</dl></section>
    </Page>
  );
}

/** Every letter sent, so HR can see what hasn't been opened. */
export function LettersSent() {
  const { state, org } = useStore();
  const visible = new Set(useVisibleEmployees().map((e) => e.id));
  const [open, setOpen] = useState<Letter | null>(null);
  const [q, setQ] = useState("");
  const [kind, setKind] = useState("");
  const all = visibleLetters(state, state.letters).filter((l) => visible.has(l.employeeId));
  const words = q.toLowerCase().trim();
  const rows = all.filter((l) => (!kind || l.kind === kind) && (!words || `${org.get(l.employeeId)?.name} ${l.employeeId} ${l.title}`.toLowerCase().includes(words)));
  return (
    <Page title="Letters" intro="Salary and promotion letters are written when the change is approved, and transfer letters when the reporting line is updated. Opening a letter is enough. Nobody has to sign. To write another letter, open the employee's record.">
      <div className="filters"><Field label="Search"><input id="letter-search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Employee or title" /></Field><Field label="Type"><select id="letter-type" value={kind} onChange={(e) => setKind(e.target.value)}><option value="">All types</option>{[...new Set(all.map((l) => l.kind))].map((k) => <option key={k}>{k}</option>)}</select></Field></div>
      <DataTable key={`${q}${kind}`} rows={rows} keyOf={(l) => l.id} empty="No letters match." columns={[
        { head: "Employee", cell: (l) => <a href={`#employee-${l.employeeId}`}><b>{org.get(l.employeeId)?.name}</b><small>{org.get(l.employeeId)?.department}</small></a> }, { head: "Letter", cell: (l) => <><button className="link" onClick={() => setOpen(l)}><b>{l.title}</b></button><small>{l.kind}</small><WarningBadge letter={l} />{l.kind === "Warning" && <small>{l.response ? "Employee responded" : "No response yet"}</small>}</> }, { head: "Sent", cell: (l) => showDate(l.date) },
        { head: "Opened", cell: (l) => (state.opened[l.id] ? showDate(state.opened[l.id]) : <Badge tone="wait">Not yet</Badge>) }, { head: "", cell: (l) => <button className="quiet" onClick={() => setOpen(l)}>Open</button> },
      ]} />{open && <LetterView letter={open} onClose={() => setOpen(null)} />}
    </Page>
  );
}
