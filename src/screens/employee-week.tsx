import { useState } from "react";
import { showDate, TODAY } from "../data/dates";
import type { Employee } from "../data/types";
import { checkAssignment, describe, hoursOf, shortBy, weekStart, type Shift, type ShiftContext } from "../shifts/shifts";
import { useStore } from "../state/store";
import { Drawer, Field, Notice, plural, useToast } from "../ui/kit";

interface WeekProps {
  site: string;
  department: string;
  days: string[];
  shifts: Shift[];
  employees: Employee[];
  context: ShiftContext;
  open: (id: string) => void;
}

const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const hoursLabel = (hours: number) => `${+hours.toFixed(2)} h`;

export function EmployeeWeek({ days, shifts, employees, site, department, context, open }: WeekProps) {
  const { dispatch } = useStore();
  const toast = useToast();
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const [candidate, setCandidate] = useState<{ employee: Employee; date: string }>();
  const [dragging, setDragging] = useState<Employee>();
  const [over, setOver] = useState("");
  const byDay = days.map(date => shifts.filter(s => s.date === date).sort((a, b) => a.start.localeCompare(b.start)));
  const vacancies = byDay.map(list => list.filter(shortBy));
  const assigned = new Set(shifts.flatMap(s => s.people.map(p => p.employeeId)));
  const words = query.trim().toLowerCase();
  const matches = employees.filter(e => e.status === "Active" &&
    (assigned.has(e.id) || ((!site || e.site === site) && (!department || e.department === department))) &&
    `${e.name} ${e.id} ${e.role}`.toLowerCase().includes(words))
    .sort((a, b) => Number(assigned.has(b.id)) - Number(assigned.has(a.id)));
  const size = 25;
  const at = Math.min(page, Math.max(0, Math.ceil(matches.length / size) - 1));
  const choose = (employee: Employee, date: string) => {
    setDragging(undefined);
    setOver("");
    setCandidate({ employee, date });
  };
  return <>
    <div className="calendar-toolbar">
      <Field label="Find an employee"><input type="search" placeholder="Name, ID or job role" value={query} onChange={e => { setQuery(e.target.value); setPage(0); }} /></Field>
      <div className="actions">
        <button className="quiet" disabled={!at} onClick={() => setPage(at - 1)}>Previous people</button>
        <span>{matches.length ? `${at * size + 1}–${Math.min(matches.length, (at + 1) * size)} of ${matches.length}` : "No matches"}</span>
        <button className="quiet" disabled={(at + 1) * size >= matches.length} onClick={() => setPage(at + 1)}>Next people</button>
      </div>
    </div>
    <p>Drag a name to an open day or select + in their row. Hours include all planned shifts this week, even those hidden by filters.</p>
    <div className="scroll employee-week" role="region" aria-label="Weekly employee schedule" tabIndex={0}>
      <table>
        <thead>
          <tr><th scope="col">Employee</th>{days.map((d,i) => <th scope="col" key={d} aria-current={d === TODAY ? "date" : undefined}>{weekdays[i]}<small>{showDate(d).slice(0,-5)}</small></th>)}</tr>
          <tr><th scope="row">Open places</th>{days.map((d,i) => <td key={d} className={over === d ? "drop-target" : ""}
            onDragOver={event => { if (dragging && vacancies[i].length) { event.preventDefault(); setOver(d); } }}
            onDragLeave={() => setOver("")}
            onDrop={event => { event.preventDefault(); if (dragging && vacancies[i].length) choose(dragging, d); }}>
            {vacancies[i].length ? plural(vacancies[i].reduce((sum,s) => sum + shortBy(s), 0), "place") : "—"}
          </td>)}</tr>
        </thead>
        <tbody>{matches.slice(at * size, (at + 1) * size).map(e => {
          const hours = (context.index.get(e.id) ?? []).reduce((n,s) => weekStart(s.date) === days[0] ? n + hoursOf(s) : n, 0);
          return <tr key={e.id}>
            <th scope="row" draggable onDragStart={event => { event.dataTransfer.setData("text/plain", e.id); setDragging(e); }} onDragEnd={() => { setDragging(undefined); setOver(""); }}>
              {e.name}<small>{e.id} · {hoursLabel(hours)}</small>
              {hours > context.rules.maxWeeklyHours && <span className="miss">{hoursLabel(hours - context.rules.maxWeeklyHours)} over limit</span>}
            </th>
            {days.map((date,i) => <td key={date}>
              {byDay[i].map(s => {
                const p = s.people.find(person => person.employeeId === e.id);
                if (!p) return null;
                const check = checkAssignment(context, s, e);
                const flag = p.status === "Absent" ? "Absent" : check.stops.length ? "Conflict" : check.warns.length ? "Check" : p.coverFor ? "Cover" : "";
                return <button key={s.id} className="quiet" onClick={() => open(s.id)} aria-label={`${e.name}, ${describe(s)} ${flag}`}>
                  {s.name}<small>{s.start}–{s.end}</small>{flag && <span className="miss">{flag}</span>}
                </button>;
              })}
              {vacancies[i].some(s => !s.people.some(p => p.employeeId === e.id)) && <button className="link" aria-label={`Assign ${e.name} on ${showDate(date)}`} onClick={() => choose(e,date)}>+</button>}
            </td>)}
          </tr>;
        })}</tbody>
      </table>
    </div>
    {candidate && <Drawer title={`Assign ${candidate.employee.name}`} onClose={() => setCandidate(undefined)}>
      <p>{candidate.employee.id} · {candidate.employee.role} · {candidate.employee.site}</p>
      {vacancies[days.indexOf(candidate.date)].map(s => {
        const { stops, warns } = checkAssignment(context, s, candidate.employee);
        if (s.people.some(p => p.employeeId === candidate.employee.id)) stops.push("is already listed on this shift");
        return <section className="panel" key={s.id}>
          <h3>{describe(s)}</h3><p>{s.site} · {s.department} · {hoursLabel(hoursOf(s))}</p>
          {[...stops,...warns].map(message => <Notice key={message} tone="alert">{candidate.employee.name} {message}.</Notice>)}
          <button disabled={!!stops.length} onClick={() => {
            dispatch({ type: "assignShift", id: s.id, employeeId: candidate.employee.id });
            toast(`${candidate.employee.name} added to ${describe(s)}`);
            setCandidate(undefined);
          }}>{stops.length ? "Unavailable" : warns.length ? "Assign with warnings" : "Assign shift"}</button>
        </section>;
      })}
    </Drawer>}
  </>;
}
