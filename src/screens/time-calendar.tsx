import { useMemo, useState } from "react";
import { PERIOD, TODAY, addMonths, monthEnd, monthStart, showDate, showMonth } from "../data/dates";
import type { Employee } from "../data/types";
import type { LeaveId, LeaveUse } from "../leave/policy";
import type { Approval } from "../state/approvals";
import { useStore } from "../state/store";
import { plural } from "../ui/kit";

export const CALENDAR_FIRST_MONTH = "2026-01";
export const CALENDAR_LAST_MONTH = "2027-12";
export const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;

export interface MonthDay {
  date: string;
  day: number;
  isToday: boolean;
}

export function buildMonthGrid(month: string, today = TODAY): (MonthDay | null)[] {
  const first = monthStart(month);
  const leading = (new Date(`${first}T00:00:00Z`).getUTCDay() + 6) % 7;
  const days = Number(monthEnd(month).slice(8));
  const cells: (MonthDay | null)[] = Array.from({ length: leading }, () => null);
  for (let day = 1; day <= days; day++) {
    const date = `${month}-${String(day).padStart(2, "0")}`;
    cells.push({ date, day, isToday: date === today });
  }
  while (cells.length % 7) cells.push(null);
  return cells;
}

export interface CalendarLeave {
  id: string;
  employeeId: string;
  policy: LeaveId;
  from: string;
  to: string;
  days: number;
  half?: "Morning" | "Afternoon";
}

export function approvedLeave(
  approvals: Approval[],
  taken: Record<string, LeaveUse[]>,
  visibleEmployeeIds?: ReadonlySet<string>,
): CalendarLeave[] {
  const allowed = (employeeId: string) => !visibleEmployeeIds || visibleEmployeeIds.has(employeeId);
  const requested = approvals.flatMap((approval): CalendarLeave[] => {
    if (approval.body.kind !== "leave" || approval.status !== "Approved" || !allowed(approval.body.request.employeeId)) return [];
    return [{ id: approval.id, ...approval.body.request }];
  });
  const recorded = Object.entries(taken).flatMap(([employeeId, uses]) =>
    allowed(employeeId)
      ? uses.map((use, index): CalendarLeave => ({ id: `${employeeId}-${index}`, employeeId, policy: use.policy, from: use.from, to: use.to ?? use.from, days: use.days }))
      : [],
  );
  return [...requested, ...recorded];
}

export function leaveOnDate(leaves: CalendarLeave[], date: string, visibleEmployeeIds?: ReadonlySet<string>): CalendarLeave[] {
  return leaves.filter((leave) => leave.from <= date && leave.to >= date && (!visibleEmployeeIds || visibleEmployeeIds.has(leave.employeeId)));
}

export function leaveInMonth(leaves: CalendarLeave[], month: string): CalendarLeave[] {
  const start = monthStart(month), end = monthEnd(month);
  return leaves.filter((leave) => leave.from <= end && leave.to >= start);
}

function EmployeeLink({ employee }: { employee: Employee }) {
  return <a href={`#employee-${employee.id}`}><b>{employee.name}</b><small>{employee.department}, {employee.site}</small></a>;
}

export function TimeCalendar({ employees }: { employees: Employee[] }) {
  const { state, employeeById } = useStore();
  const visibleIds = useMemo(() => new Set(employees.map((employee) => employee.id)), [employees]);
  const policies = useMemo(() => new Map(state.leavePolicies.map((policy) => [policy.id, policy])), [state.leavePolicies]);
  const [month, setMonth] = useState(PERIOD.key);
  const [selected, setSelected] = useState(TODAY);
  const [view, setView] = useState<"Calendar" | "List">("Calendar");
  const grid = useMemo(() => buildMonthGrid(month), [month]);
  const allLeave = useMemo(() => approvedLeave(state.approvals, state.leaveTaken, visibleIds), [state.approvals, state.leaveTaken, visibleIds]);
  const monthLeave = useMemo(() => leaveInMonth(allLeave, month).sort((a, b) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to) || (employeeById.get(a.employeeId)?.name ?? a.employeeId).localeCompare(employeeById.get(b.employeeId)?.name ?? b.employeeId)), [allLeave, month, employeeById]);
  const selectedLeave = leaveOnDate(allLeave, selected);

  const move = (amount: number) => {
    const next = addMonths(month, amount);
    if (next < CALENDAR_FIRST_MONTH || next > CALENDAR_LAST_MONTH) return;
    setMonth(next);
    setSelected(next === TODAY.slice(0, 7) ? TODAY : monthStart(next));
  };
  const nameOf = (employeeId: string) => employeeById.get(employeeId)?.name ?? employeeId;
  const typeOf = (leave: CalendarLeave) => policies.get(leave.policy)?.name ?? leave.policy;

  return (
    <section className="time-calendar" aria-labelledby="time-calendar-title">
      <header className="page-head small">
        <div><h2 id="time-calendar-title">Team calendar</h2><p>Approved leave for people in your permitted view.</p></div>
        <div className="tabs" role="group" aria-label="Calendar view">{(["Calendar", "List"] as const).map((option) => <button key={option} aria-pressed={view === option} onClick={() => setView(option)}>{option}</button>)}</div>
      </header>
      <div className="calendar-toolbar">
        <button className="quiet" aria-label="Previous month" disabled={month <= CALENDAR_FIRST_MONTH} onClick={() => move(-1)}>Previous</button>
        <h3 aria-live="polite">{showMonth(month)}</h3>
        <button className="quiet" aria-label="Next month" disabled={month >= CALENDAR_LAST_MONTH} onClick={() => move(1)}>Next</button>
        <button className="quiet" disabled={month === PERIOD.key} onClick={() => { setMonth(PERIOD.key); setSelected(TODAY); }}>This month</button>
      </div>
      {view === "Calendar" ? <>
        <div className="calendar-weekdays" aria-label="Weekdays">{WEEKDAYS.map((weekday) => <span key={weekday}>{weekday}</span>)}</div>
        <ol className="month-calendar" aria-label={`Approved leave in ${showMonth(month)}`}>
          {grid.map((day, index) => day ? <li key={day.date} className={`calendar-day${day.isToday ? " today" : ""}${day.date === selected ? " selected" : ""}`}>
            <button
              type="button"
              aria-pressed={day.date === selected}
              aria-current={day.isToday ? "date" : undefined}
              aria-label={`${showDate(day.date)}${leaveOnDate(allLeave, day.date).length ? `. ${plural(new Set(leaveOnDate(allLeave, day.date).map((leave) => leave.employeeId)).size, "person", "people")} on approved leave` : ". No approved leave"}`}
              onClick={() => setSelected(day.date)}
            >
              <time dateTime={day.date}>{day.day}</time>
              {leaveOnDate(allLeave, day.date).length > 0 && <span className="day-leave-count">{plural(new Set(leaveOnDate(allLeave, day.date).map((leave) => leave.employeeId)).size, "person", "people")} away</span>}
              <span className="leave-pills">{leaveOnDate(allLeave, day.date).slice(0, 2).map((leave) => <span className={`leave-pill leave-${leave.policy}`} key={leave.id} title={`${nameOf(leave.employeeId)}: ${typeOf(leave)}${leave.half ? `, ${leave.half.toLowerCase()} half day` : ""}`}><i aria-hidden="true" />{nameOf(leave.employeeId)}</span>)}</span>
              {leaveOnDate(allLeave, day.date).length > 2 && <small>+{leaveOnDate(allLeave, day.date).length - 2} more</small>}
            </button>
          </li> : <li className="calendar-day blank" aria-hidden="true" key={`blank-${index}`} />)}
        </ol>
        <section className="day-detail" aria-labelledby="day-detail-title">
          <h3 id="day-detail-title" aria-live="polite">{showDate(selected)}</h3>
          {selectedLeave.length ? <>
            <p>{plural(new Set(selectedLeave.map((leave) => leave.employeeId)).size, "person", "people")} on approved leave.</p>
            <ul className="plain day-leave-detail">{selectedLeave.map((leave) => {
              const employee = employeeById.get(leave.employeeId);
              return <li key={leave.id}>{employee && visibleIds.has(employee.id) ? <EmployeeLink employee={employee} /> : <b>{nameOf(leave.employeeId)}</b>}<span className={`leave-pill leave-${leave.policy}`}>{typeOf(leave)}</span><small>{leave.from <= selected && leave.to >= selected && leave.from !== leave.to ? `${showDate(leave.from)} to ${showDate(leave.to)}` : "One day"}{leave.half ? `, ${leave.half.toLowerCase()} half day` : ""}</small></li>;
            })}</ul>
          </> : <p className="empty">No approved leave on this day.</p>}
        </section>
      </> : <ol className="chronological-leave" aria-label={`Chronological approved leave in ${showMonth(month)}`}>
        {monthLeave.map((leave) => {
          const employee = employeeById.get(leave.employeeId);
          return <li key={leave.id}>
            <time dateTime={leave.from}>{showDate(leave.from)}</time>
            <div>{employee && visibleIds.has(employee.id) ? <EmployeeLink employee={employee} /> : <b>{nameOf(leave.employeeId)}</b>}<p>{leave.from === leave.to ? "One day" : `to ${showDate(leave.to)}`}{leave.half ? `, ${leave.half.toLowerCase()} half day` : ""}</p></div>
            <span className={`leave-pill leave-${leave.policy}`}>{typeOf(leave)}</span>
          </li>;
        })}
        {!monthLeave.length && <li className="empty">No approved leave in {showMonth(month)}.</li>}
      </ol>}
    </section>
  );
}
