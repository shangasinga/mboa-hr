import { useMemo, useState, type FormEvent } from "react";
import { PERIOD, TODAY, addDays, isDate, showDate } from "../data/dates";
import { DEPARTMENTS, SITES, TEAMS } from "../data/seed";
import type { Employee } from "../data/types";
import { MAX_CSV_BYTES } from "../payroll/inputs";
import { previewAssignments, scheduleCsv } from "../shifts/assignment-csv";
import { saveFile } from "../ui/files";
import { ABSENCE_REASONS, checkAssignment, describe, hoursOf, overtimePay, planned, replacementsFor, shortBy, swapProblem, weekStart, type Shift, type ShiftDraft, type ShiftPerson, type ShiftType, type Swap } from "../shifts/shifts";
import { canManageShift, shiftContext } from "../state/more-actions";
import { canSeePay } from "../state/access";
import { may, seesOf } from "../state/permissions";
import { useStore } from "../state/store";
import { Badge, ConfirmButton, DataTable, Drawer, Field, Notice, Page, count, money, plural, useToast } from "../ui/kit";
import { useVisibleEmployees } from "./employees";
import { PickEmployee } from "./settings/parts";
import { EmployeeWeek } from "./employee-week";

const DAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const TABS = ["Schedule", "Swap requests", "Cover overtime", "Shift types and rules", "Team rotation"] as const;
const useContextOf = () => { const { state } = useStore(); return useMemo(() => shiftContext(state), [state.shifts, state.approvals, state.absentToday, state.shiftRules]); };

export function Shifts() {
  const { state } = useStore();
  const [tab, setTab] = useState<(typeof TABS)[number]>("Schedule");
  const swaps = state.swaps.filter((s) => { const shift = state.shifts.find((x) => x.id === s.shiftId); return shift && canManageShift(state, shift); });
  const overtime = state.shifts.flatMap((shift) => canManageShift(state, shift) || may(state, "Approve payroll inputs") ? shift.people.filter((p) => p.overtime).map((p) => ({ shift, p })) : []);
  const tally: Partial<Record<(typeof TABS)[number], number>> = { "Swap requests": swaps.filter((s) => s.status === "Waiting for manager").length, "Cover overtime": overtime.filter(({ p }) => p.overtime!.status === "Proposed").length };
  return (
    <Page title="Shifts" intro="Plan shifts, assign people, and find cover when someone is absent."
      actions={<button className="quiet" onClick={() => {
        const questions = document.querySelector<HTMLDetailsElement>("main details.ask");
        if (questions) { questions.open = true; questions.querySelector("textarea")?.focus(); }
      }}>Give feedback</button>}>
      <div className="tabs" role="group" aria-label="Shift sections">{TABS.map((t) => <button key={t} aria-pressed={tab === t} onClick={() => setTab(t)}>{t}{tally[t] ? ` (${tally[t]})` : ""}</button>)}</div>
      {tab === "Schedule" && <Schedule />}
      {tab === "Swap requests" && <SwapRequests swaps={swaps} />}
      {tab === "Cover overtime" && <CoverOvertime rows={overtime} />}
      {tab === "Shift types and rules" && <TypesAndRules />}
      {tab === "Team rotation" && <Rotation />}
    </Page>
  );
}

function Schedule() {
  const { state, dispatch, employeeById } = useStore();
  const visible = useVisibleEmployees();
  const [importing, setImporting] = useState(false);
  const [issuesOnly, setIssuesOnly] = useState(false);
  const [byEmployee, setByEmployee] = useState(true);
  const toast = useToast();
  const c = useContextOf();
  const me = employeeById.get(state.user.employeeId)!;
  const everything = seesOf(state) === "Everyone";
  const [week, setWeek] = useState(weekStart(TODAY));
  const [site, setSite] = useState(everything ? "" : me.site);
  const [department, setDepartment] = useState("");
  const [open, setOpen] = useState("");
  const [form, setForm] = useState<{ shift: ShiftDraft; copyPeopleFrom?: string } | null>(null);
  const days = Array.from({ length: 7 }, (_, i) => addDays(week, i));
  const shifts = state.shifts.filter((s) => s.date >= week && s.date <= days[6] && (!site || s.site === site) && (!department || s.department === department) && canManageShift(state, s));
  const conflicts = new Map(shifts.map(s => [s.id, planned(s).filter(p => {
    const e = employeeById.get(p.employeeId);
    return !e || checkAssignment(c, s, e).stops.length > 0;
  }).length]));
  const needsCover = (s: Shift) => s.people.filter(p => p.status === "Absent" && !p.coveredBy).length;
  const uncovered = shifts.reduce((n, s) => n + needsCover(s), 0);
  const issues = shifts.filter(s => shortBy(s) || conflicts.get(s.id) || needsCover(s));
  const displayed = issuesOnly ? issues : shifts;
  const type = state.shiftTypes[0];
  const blank = (date: string): ShiftDraft => ({ id: "", date, name: type?.name ?? "", start: type?.start ?? "08:00", end: type?.end ?? "16:00", breakMinutes: type?.breakMinutes ?? 30, site: site || me.site, department: department || (everything ? DEPARTMENTS[0] : me.department), needed: 5, notes: "" });
  const chosen = state.shifts.find((s) => s.id === open);
  const canCopy = shifts.some((s) => !state.shifts.some((x) => x.date === addDays(s.date, 7) && x.name === s.name && x.start === s.start && x.site === s.site && x.department === s.department));
  return <>
    <div className="filters">
      {everything && <Field label="Site"><select id="shift-site" value={site} onChange={(e) => setSite(e.target.value)}><option value="">All sites</option>{SITES.map((s) => <option key={s.name}>{s.name}</option>)}</select></Field>}
      <Field label="Department"><select id="shift-department" value={department} onChange={(e) => setDepartment(e.target.value)}><option value="">All departments</option>{DEPARTMENTS.map((d) => <option key={d}>{d}</option>)}</select></Field>
      {may(state, "Set shifts") && <span className="actions">
        <button className="quiet" onClick={() => setImporting(true)}>Import assignments</button>
        <button className="quiet" disabled={!displayed.length} onClick={async () => toast(await saveFile(`schedule-${week}.csv`, scheduleCsv(displayed, visible), { sensitive: true }))}>Export schedule CSV</button>
      </span>}
    </div>
    {importing && <AssignmentImport shifts={displayed} visible={visible} onClose={() => setImporting(false)} />}
    <dl className="facts"><div><dt>Shifts this week</dt><dd>{count(shifts.length)}</dd></div><div className={shifts.some(shortBy) ? "hot" : ""}><dt>Places to fill</dt><dd>{count(shifts.reduce((n, s) => n + shortBy(s), 0))}</dd></div><div className={uncovered ? "hot" : ""}><dt>Absent without cover</dt><dd>{count(uncovered)}</dd></div><div><dt>Assignment conflicts</dt><dd>{count([...conflicts.values()].reduce((n, value) => n + value, 0))}</dd></div></dl>
    <section>
      <div className="calendar-toolbar"><span className="actions"><button className="quiet" onClick={() => setWeek(addDays(week, -7))}>Previous</button><button className="quiet" disabled={week === weekStart(TODAY)} onClick={() => setWeek(weekStart(TODAY))}>This week</button><button className="quiet" onClick={() => setWeek(addDays(week, 7))}>Next</button></span>
        <h2 aria-live="polite">{showDate(week)} to {showDate(days[6])}</h2>
        <span className="actions"><button className="quiet" disabled={!canCopy} title={canCopy ? "" : "Next week already has these shifts"} onClick={() => { dispatch({ type: "copyWeek", from: week, site, department }); toast("Copied. People on leave or already booked were left out."); setWeek(addDays(week, 7)); }}>Copy to next week</button><button onClick={() => setForm({ shift: blank(days.includes(TODAY) ? TODAY : week) })}>Create shift</button></span></div>
      <div className="calendar-toolbar">
        <div className="tabs" role="group" aria-label="Schedule view">
          <button aria-pressed={byEmployee} onClick={() => setByEmployee(true)}>By employee</button>
          <button aria-pressed={!byEmployee} onClick={() => setByEmployee(false)}>By shift</button>
        </div>
        <label className="tick"><input type="checkbox" checked={issuesOnly} onChange={event => setIssuesOnly(event.target.checked)} />Only gaps, conflicts or uncovered absences ({issues.length})</label>
      </div>
      {issuesOnly && !issues.length && <p className="empty">No shifts need attention in this view.</p>}
      {byEmployee ? <EmployeeWeek key={`${week}-${site}-${department}`} days={days} shifts={displayed} context={c} open={setOpen}
        employees={visible} site={site} department={department} /> :
      <ol className="shift-board">{days.map((date, i) => {
        const holiday = state.settings.holidays.find((h) => h.date === date);
        const list = displayed.filter((s) => s.date === date).sort((a, b) => a.start.localeCompare(b.start) || a.site.localeCompare(b.site));
        return <li key={date} className={date === TODAY ? "today" : ""}><header><b>{DAY_NAMES[i]}</b><span>{showDate(date).slice(0, -5)}</span></header>{holiday && <small className="holiday">{holiday.name}</small>}
          {list.map((s) => { const short = shortBy(s), bad = conflicts.get(s.id) ?? 0, cover = needsCover(s); return <button key={s.id} className={`shift-card${short || bad || cover ? " short" : ""}`} onClick={() => setOpen(s.id)}><b>{s.name}</b><span>{s.start} to {s.end}</span><small>{s.department}{!site && `, ${s.site}`}</small><span className={`badge ${short || bad || cover ? "wait" : "good"}`}>{planned(s).length} of {s.needed}</span>{bad > 0 && <span className="badge alert">{plural(bad, "conflict")}</span>}{cover > 0 && <small>{cover} need cover</small>}</button>; })}
          <button className="link" aria-label={`Create a shift on ${showDate(date)}`} onClick={() => setForm({ shift: blank(date) })}>+ Add</button></li>;
      })}</ol>}
    </section>
    {chosen && !form && <ShiftDrawer shift={chosen} onClose={() => setOpen("")} onEdit={() => { const { people: _, ...draft } = chosen; setForm({ shift: draft }); }} onDuplicate={() => { const { people: _, ...draft } = chosen; setForm({ shift: { ...draft, id: "", date: addDays(chosen.date, 1) }, copyPeopleFrom: chosen.id }); }} />}
    {form && <ShiftForm {...form} onClose={() => setForm(null)} onSaved={(text) => { setForm(null); setOpen(""); toast(text); }} />}
  </>;
}

function AssignmentImport({ shifts, visible, onClose }: { shifts: Shift[]; visible: Employee[]; onClose: () => void }) {
  const { state, dispatch } = useStore();
  const toast = useToast();
  const [text, setText] = useState<string>();
  const [error, setError] = useState("");
  const [reading, setReading] = useState(false);
  const preview = useMemo(() => text === undefined ? undefined : previewAssignments(text, state, visible), [text, state, visible]);
  const rows = preview?.rows ?? [];
  const errors = rows.filter((r) => r.error).length;
  const apply = () => {
    if (!rows.length || errors) return;
    for (const { id, employeeId } of rows) dispatch({ type: "assignShift", id, employeeId });
    toast(`Added ${plural(rows.length, "assignment")}.`);
    onClose();
  };
  return <Drawer title="Import assignments" onClose={onClose}>
    <p>The template lists open places in this view. Fill in employee IDs and delete unused rows. Only shift_id and employee_id are read. You can add people to any existing shift you manage.</p>
    <button className="quiet" onClick={async () => toast(await saveFile("shift-assignments.csv", scheduleCsv(shifts, visible, true)))}>Download CSV template</button>
    <Field label="Assignments CSV" hint="Up to 2 MB"><input id="shift-csv" type="file" accept=".csv,text/csv" disabled={reading} onChange={async (event) => {
      const file = event.target.files?.[0];
      setText(undefined);
      setError("");
      if (!file) return;
      event.target.value = "";
      if (file.size > MAX_CSV_BYTES) return setError("Choose a CSV up to 2 MB.");
      setReading(true);
      try { setText(await file.text()); }
      catch { setError("Could not read this file. Try saving it as CSV again."); }
      finally { setReading(false); }
    }} /></Field>
    {reading && <p role="status">Reading file…</p>}
    {(error || preview?.error) && <Notice tone="alert">{error || preview?.error}</Notice>}
    {rows.length > 0 && <>
      <h3>Preview · {plural(rows.length, "assignment")}</h3>
      {errors > 0 && <Notice tone="alert">Fix {plural(errors, "error")} and upload again. Nothing has been added.</Notice>}
      <DataTable rows={rows} keyOf={(r) => String(r.line)} empty="No assignments." columns={[
        { head: "Row", cell: (r) => r.line },
        { head: "Assignment", cell: (r) => <><b>{r.name} {r.employeeId}</b><small>{r.id} {r.shift}</small></> },
        { head: "Check", cell: (r) => r.error ? <span className="miss">{r.error}</span> : r.warnings.length ? <Warnings list={r.warnings} /> : "Ready" },
      ]} />
      <button disabled={!!errors} onClick={apply}>Import {plural(rows.length, "assignment")}</button>
    </>}
  </Drawer>;
}

function ShiftForm({ shift, copyPeopleFrom, onClose, onSaved }: { shift: ShiftDraft; copyPeopleFrom?: string; onClose: () => void; onSaved: (text: string) => void }) {
  const { state, dispatch, employeeById } = useStore();
  const c = useContextOf();
  const [f, setF] = useState(shift);
  const [repeat, setRepeat] = useState(1);
  const [withPeople, setWithPeople] = useState(Boolean(copyPeopleFrom));
  const set = (part: Partial<ShiftDraft>) => setF({ ...f, ...part });
  const everything = seesOf(state) === "Everyone";
  const old = state.shifts.find((s) => s.id === f.id);
  const ready = isDate(f.date) && f.start && f.end && f.start !== f.end;
  const blocked = old && ready ? planned(old).flatMap((p) => { const e = employeeById.get(p.employeeId)!; const stop = checkAssignment(c, f, e).stops[0]; return stop ? [`${e.name} ${stop}.`] : []; }) : [];
  const paid = old && (old.date !== f.date || old.start !== f.start || old.end !== f.end) && old.people.some((p) => p.overtime?.status === "Approved");
  const hours = ready ? hoursOf(f) : 0;
  const problem = !f.name.trim() ? "Give the shift a name." : !ready || hours <= 0 ? "Check the date, times and break." : !(Number.isInteger(f.needed) && f.needed >= 1 && f.needed <= 500) ? "Enter how many people are needed." : !canManageShift(state, f) ? "You can only plan shifts for your own department and site." : paid ? "Cover overtime is already approved for this shift, so its times can't change." : "";
  const save = (event: FormEvent) => { event.preventDefault(); if (problem || blocked.length) return; dispatch({ type: "saveShift", shift: f, repeat, copyPeopleFrom: withPeople ? copyPeopleFrom : undefined }); onSaved(f.id ? "Shift saved" : repeat > 1 ? `${repeat} shifts created` : "Shift created"); };
  return <Drawer title={f.id ? "Edit shift" : copyPeopleFrom ? "Copy shift" : "Create shift"} onClose={onClose}><form onSubmit={save}>
    {state.shiftTypes.length > 0 && <Field label="Start from a shift type" hint="Fills in the name and times"><select id="shift-type" value="" onChange={(e) => { const t = state.shiftTypes.find((x) => x.id === e.target.value); if (t) set({ name: t.name, start: t.start, end: t.end, breakMinutes: t.breakMinutes }); }}><option value="">Choose a type</option>{state.shiftTypes.map((t) => <option key={t.id} value={t.id}>{t.name}, {t.start} to {t.end}</option>)}</select></Field>}
    <div className="two">
      <Field label="Name"><input id="shift-name" value={f.name} onChange={(e) => set({ name: e.target.value })} required /></Field>
      <Field label={repeat > 1 ? "First day" : "Date"}><input id="shift-date" type="date" value={f.date} onChange={(e) => set({ date: e.target.value })} required /></Field>
      <Field label="Starts"><input id="shift-start" type="time" value={f.start} onChange={(e) => set({ start: e.target.value })} required /></Field>
      <Field label="Ends" hint={ready && f.end < f.start ? "Ends the next day" : undefined}><input id="shift-end" type="time" value={f.end} onChange={(e) => set({ end: e.target.value })} required /></Field>
      <Field label="Break (minutes)"><input id="shift-break" type="number" min="0" max="240" value={f.breakMinutes} onChange={(e) => set({ breakMinutes: Number(e.target.value) })} required /></Field>
      <Field label="People needed"><input id="shift-needed" type="number" min="1" max="500" value={f.needed} onChange={(e) => set({ needed: Number(e.target.value) })} required /></Field>
      <Field label="Site"><select id="shift-form-site" disabled={!everything} value={f.site} onChange={(e) => set({ site: e.target.value })}>{SITES.map((s) => <option key={s.name}>{s.name}</option>)}</select></Field>
      <Field label="Department"><select id="shift-form-department" value={f.department} onChange={(e) => set({ department: e.target.value })}>{DEPARTMENTS.map((d) => <option key={d}>{d}</option>)}</select></Field>
      {!f.id && <Field label="Repeat for (days)" hint="1 creates one shift"><input id="shift-repeat" type="number" min="1" max="31" value={repeat} onChange={(e) => setRepeat(Math.min(31, Math.max(1, Number(e.target.value) || 1)))} /></Field>}
    </div>
    {copyPeopleFrom && <label className="tick"><input id="shift-people" type="checkbox" checked={withPeople} onChange={(e) => setWithPeople(e.target.checked)} /> Copy the people too, leaving out anyone who isn't free</label>}
    <Field label="Notes"><textarea id="shift-notes" rows={2} value={f.notes} onChange={(e) => set({ notes: e.target.value })} /></Field>
    {ready && hours > 0 && <p>{+hours.toFixed(2)} paid hours a person.</p>}
    {problem && <Notice tone="alert">{problem}</Notice>}
    {blocked.length > 0 && <Notice tone="alert"><b>Remove these people first:</b> {blocked.join(" ")}</Notice>}
    <button disabled={Boolean(problem) || blocked.length > 0}>{f.id ? "Save changes" : "Create"}</button>
  </form></Drawer>;
}

const Warnings = ({ list }: { list: string[] }) => <>{list.map((text) => <small key={text} className="warn-line">{text[0].toUpperCase() + text.slice(1)}</small>)}</>;

function ShiftDrawer({ shift, onClose, onEdit, onDuplicate }: { shift: Shift; onClose: () => void; onEdit: () => void; onDuplicate: () => void }) {
  const { state, dispatch, employeeById } = useStore();
  const c = useContextOf();
  const visible = useVisibleEmployees();
  const [absent, setAbsent] = useState<{ id: string; reason: string } | null>(null);
  const [covering, setCovering] = useState("");
  const [adding, setAdding] = useState<Employee>();
  const [pickerKey, setPickerKey] = useState(0);
  const [status, setStatus] = useState("");
  const paid = shift.people.some((p) => p.overtime?.status === "Approved");
  const ids = new Set(visible.map((e) => e.id));
  const check = adding && checkAssignment(c, shift, adding);
  const short = shortBy(shift);
  const suggestions = useMemo(() => (short || covering ? replacementsFor(c, shift, visible) : []), [c, shift, visible, short, covering]);
  const add = (e: Employee) => { dispatch({ type: "assignShift", id: shift.id, employeeId: e.id }); setAdding(undefined); setPickerKey(pickerKey + 1); setStatus(`${e.name} added.`); };
  const row = (p: ShiftPerson) => {
    const e = employeeById.get(p.employeeId)!;
    const result = p.status === "Planned" ? checkAssignment(c, shift, e) : { stops: [], warns: [] };
    return <li key={p.employeeId}>
      <div className="shift-person"><a href={`#employee-${e.id}`}><b>{e.name}</b><small>{e.role}, {e.id}</small></a>
        {p.status === "Absent" ? <Badge tone={p.coveredBy ? "plain" : "alert"}>Absent: {p.reason?.toLowerCase()}</Badge> : p.coverFor ? <Badge tone="good">Covers {employeeById.get(p.coverFor)?.name}</Badge> : null}
        <span className="actions">
          {p.status === "Planned" && !p.coverFor && absent?.id !== p.employeeId && <button className="quiet" onClick={() => setAbsent({ id: p.employeeId, reason: ABSENCE_REASONS[0] })}>Mark absent</button>}
          {p.status === "Absent" && !p.coveredBy && <><button className="quiet" onClick={() => { dispatch({ type: "shiftAbsence", id: shift.id, employeeId: p.employeeId, absent: false }); setCovering(""); setStatus(`${e.name} is back on the shift, unless leave or another shift prevents it.`); }}>Mark present</button><button onClick={() => setCovering(covering === p.employeeId ? "" : p.employeeId)}>Find cover</button></>}
          {!p.coveredBy && p.overtime?.status !== "Approved" && <button className="quiet" onClick={() => { dispatch({ type: "unassignShift", id: shift.id, employeeId: p.employeeId }); setStatus(`${e.name} removed.`); }}>{p.coverFor ? "Remove cover" : "Remove"}</button>}
        </span></div>
      {p.coveredBy && <small>Covered by {employeeById.get(p.coveredBy)?.name}</small>}
      {p.overtime && <small>Cover overtime: {p.overtime.hours} hours, {p.overtime.status.toLowerCase()}</small>}
      {result.stops.length > 0 && <p><span className="miss">{e.name} {result.stops.join("; ")}</span></p>}<Warnings list={result.warns} />
      {absent?.id === p.employeeId && <div className="inline-form"><Field label="Why?"><select id="absence-reason" value={absent.reason} onChange={(event) => setAbsent({ ...absent, reason: event.target.value })}>{ABSENCE_REASONS.map((r) => <option key={r}>{r}</option>)}</select></Field><button className="quiet" onClick={() => setAbsent(null)}>Cancel</button><button onClick={() => { dispatch({ type: "shiftAbsence", id: shift.id, employeeId: p.employeeId, absent: true, reason: absent.reason }); setAbsent(null); setCovering(p.employeeId); setStatus(`${e.name} is marked absent. Choose who covers.`); }}>Save absence</button></div>}
      {covering === p.employeeId && p.status === "Absent" && !p.coveredBy && <div className="cover-box"><b>Who can cover for {e.name}?</b>{suggestions.length ? <ul className="plain">{suggestions.map(({ employee, check: result, weekHours }) => <li key={employee.id}><div className="shift-person"><span><b>{employee.name}</b><small>{employee.role}, {+weekHours.toFixed(1)} hours planned this week{canSeePay(state, employee.id) && `, overtime ${money(overtimePay(employee, hoursOf(shift), state.shiftRules))}`}</small><Warnings list={result.warns} /></span><button onClick={() => { dispatch({ type: "coverShift", id: shift.id, employeeId: p.employeeId, replacementId: employee.id }); setCovering(""); setStatus(`${employee.name} covers this shift. HR must approve the overtime.`); }}>Choose</button></div></li>)}</ul> : <p className="empty">Nobody in this department is free.</p>}</div>}
    </li>;
  };
  return <Drawer title={`${shift.name} shift`} onClose={onClose}>
    <p><b>{showDate(shift.date)}, {shift.start} to {shift.end}</b><br />{shift.department}, {shift.site}. {+hoursOf(shift).toFixed(2)} paid hours.{shift.notes && <><br />{shift.notes}</>}</p>
    <div className="actions"><button className="quiet" onClick={onEdit}>Edit</button><button className="quiet" onClick={onDuplicate}>Copy</button><ConfirmButton className="quiet" disabled={paid} question="Delete this shift and everyone's place on it?" yes="Delete shift" onConfirm={() => { dispatch({ type: "deleteShift", id: shift.id }); onClose(); }}>Delete</ConfirmButton>{paid && <small>Approved overtime keeps this shift on record.</small>}</div>
    <p role="status" className="save-state">{status}</p>
    <section className="stack"><h3>People <Badge tone={short ? "wait" : "good"}>{planned(shift).length} of {shift.needed}</Badge></h3>
      {shift.people.length ? <ul className="plain">{shift.people.map(row)}</ul> : <p className="empty">Nobody is assigned yet.</p>}</section>
    <section className="stack"><h3>Add someone</h3>
      <PickEmployee key={pickerKey} id="shift-add" label="Employee" value={adding} onPick={setAdding} skip={(e) => !ids.has(e.id) || shift.people.some((p) => p.employeeId === e.id)} />
      {adding && check && <>{check.stops.length > 0 && <Notice tone="alert">{adding.name} {check.stops.join("; ")}.</Notice>}{check.warns.length > 0 && <Notice><b>Check first:</b> {adding.name} {check.warns.join("; ")}.</Notice>}<button disabled={check.stops.length > 0} onClick={() => add(adding)}>Add {adding.name}</button></>}
      {!adding && short > 0 && suggestions.length > 0 && <><small>Free in this department:</small><div className="actions">{suggestions.map(({ employee }) => <button key={employee.id} className="quiet" onClick={() => add(employee)}>+ {employee.name}</button>)}</div></>}
    </section>
  </Drawer>;
}

function useSwapText() {
  const { state, employeeById } = useStore();
  return (s: Swap) => { const a = state.shifts.find((x) => x.id === s.shiftId), b = state.shifts.find((x) => x.id === s.withShiftId); return { one: employeeById.get(s.employeeId)?.name ?? "", two: employeeById.get(s.withEmployeeId)?.name ?? "", a: a ? describe(a) : "Deleted shift", b: b ? describe(b) : "Deleted shift" }; };
}
const swapTone = (s: Swap) => (s.status === "Approved" ? "good" : s.status.startsWith("Waiting") ? "wait" : "plain") as "good" | "wait" | "plain";

function SwapRequests({ swaps }: { swaps: Swap[] }) {
  const { state, dispatch, employeeById } = useStore();
  const text = useSwapText();
  const c = useContextOf();
  return <section><h2>Swap requests</h2><p>Employees ask from <b>My page</b>. The colleague accepts first, then you decide.</p><DataTable rows={swaps} keyOf={(s) => s.id} empty="No swap requests." columns={[
    { head: "Gives up", cell: (s) => <><b>{text(s).one}</b><small>{text(s).a}</small></> }, { head: "Takes", cell: (s) => <><b>{text(s).two}</b><small>{text(s).b}</small></> },
    { head: "Reason", cell: (s) => s.reason }, { head: "Status", cell: (s) => <><Badge tone={swapTone(s)}>{s.status}</Badge>{s.decidedBy && <small>{s.decidedBy}</small>}</> },
    { head: "", cell: (s) => { if (s.status !== "Waiting for manager" || [s.employeeId, s.withEmployeeId].includes(state.user.employeeId)) return null; const problem = swapProblem(c, state.shifts, s, (id) => employeeById.get(id)); return <>{problem && <small className="miss">{problem}</small>}<span className="actions"><button className="quiet" onClick={() => dispatch({ type: "decideSwap", id: s.id, yes: false })}>Decline</button><button disabled={Boolean(problem)} onClick={() => dispatch({ type: "decideSwap", id: s.id, yes: true })}>Approve</button></span></>; } },
  ]} /></section>;
}

function CoverOvertime({ rows }: { rows: { shift: Shift; p: ShiftPerson }[] }) {
  const { state, dispatch, employeeById } = useStore();
  const [hours, setHours] = useState<Record<string, string>>({});
  const decide = may(state, "Approve payroll inputs");
  const keyOf = ({ shift, p }: (typeof rows)[number]) => `${shift.id}-${p.employeeId}`;
  const closed = ["Approved", "Locked"].includes(state.run.status);
  return <section><h2>Overtime for covering a shift</h2><p>Approved amounts go to the monthly inputs for the month of the shift. The rate is {state.shiftRules.overtimeFactor} times hourly pay.</p>
    {!decide && <Notice>HR approves these amounts.</Notice>}
    <DataTable rows={rows} keyOf={keyOf} empty="No cover shifts yet." columns={[
      { head: "Employee", cell: ({ p }) => <><b>{employeeById.get(p.employeeId)?.name}</b><small>Covers {employeeById.get(p.coverFor!)?.name}</small></> }, { head: "Shift", cell: ({ shift }) => describe(shift) },
      { head: "Hours", num: true, cell: (row) => (decide && row.p.overtime!.status === "Proposed" ? <input className="short-input" type="number" min="0.5" max="24" step="0.5" aria-label={`Hours for ${employeeById.get(row.p.employeeId)?.name}`} value={hours[keyOf(row)] ?? row.p.overtime!.hours} onChange={(e) => setHours({ ...hours, [keyOf(row)]: e.target.value })} /> : row.p.overtime!.hours) },
      { head: "Amount", num: true, cell: (row) => { const e = employeeById.get(row.p.employeeId)!; return canSeePay(state, e.id) ? money(row.p.overtime!.status === "Proposed" ? overtimePay(e, Number(hours[keyOf(row)] ?? row.p.overtime!.hours) || 0, state.shiftRules) : row.p.overtime!.amount) : "Hidden"; } },
      { head: "Status", cell: ({ p }) => <Badge tone={p.overtime!.status === "Approved" ? "good" : p.overtime!.status === "Proposed" ? "wait" : "plain"}>{p.overtime!.status}</Badge> },
      { head: "", cell: (row) => { const { shift, p } = row; if (!decide || p.overtime!.status !== "Proposed") return null; const value = Number(hours[keyOf(row)] ?? p.overtime!.hours), late = shift.date < PERIOD.start || (shift.date <= PERIOD.end && closed); return <>{late && <small className="miss">This month's payroll is closed. Start a correction first.</small>}<span className="actions"><button className="quiet" onClick={() => dispatch({ type: "decideOvertime", id: shift.id, employeeId: p.employeeId, yes: false, hours: value })}>Reject</button><button disabled={late || !(value > 0 && value <= 24) || p.employeeId === state.user.employeeId} onClick={() => dispatch({ type: "decideOvertime", id: shift.id, employeeId: p.employeeId, yes: true, hours: value })}>Approve</button></span></>; } },
    ]} /></section>;
}

function TypesAndRules() {
  const { state, dispatch } = useStore();
  const toast = useToast();
  const [edit, setEdit] = useState<ShiftType | null>(null);
  const [rules, setRules] = useState(state.shiftRules);
  const change = seesOf(state) === "Everyone";
  const same = edit && state.shiftTypes.some((t) => t.id !== edit.id && t.name.toLowerCase() === edit.name.trim().toLowerCase());
  const bad = edit && (!edit.name.trim() || !edit.start || !edit.end || edit.start === edit.end || hoursOf({ date: TODAY, ...edit }) <= 0);
  return <>
    <section><header className="panel-head"><div><h2>Shift types</h2><p>Ready-made times for new shifts. Changing one doesn't change shifts already planned.</p></div>{change && <button onClick={() => setEdit({ id: "", name: "", start: "08:00", end: "16:00", breakMinutes: 30 })}>Add a type</button>}</header>
      <DataTable rows={state.shiftTypes} keyOf={(t) => t.id} empty="No shift types yet." columns={[
        { head: "Name", cell: (t) => <b>{t.name}</b> }, { head: "Starts", cell: (t) => t.start }, { head: "Ends", cell: (t) => t.end }, { head: "Break", cell: (t) => `${t.breakMinutes} minutes` }, { head: "Paid hours", num: true, cell: (t) => +hoursOf({ date: TODAY, ...t }).toFixed(2) },
        ...(change ? [{ head: "", cell: (t: ShiftType) => <span className="actions"><button className="quiet" onClick={() => setEdit(t)}>Edit</button><ConfirmButton className="quiet" question={`Delete the ${t.name} type? Planned shifts stay.`} yes="Delete" onConfirm={() => dispatch({ type: "deleteShiftType", id: t.id })}>Delete</ConfirmButton></span> }] : []),
      ]} /></section>
    <section className="narrow"><h2>Rules</h2><p>These are company choices, not legal advice. They produce warnings, and set the overtime rate for cover.</p><form onSubmit={(e) => { e.preventDefault(); dispatch({ type: "saveShiftRules", rules }); toast("Rules saved"); }}>
      <div className="two">{([["minRestHours", "Rest between shifts (hours)", 0, 24, 1], ["maxWeeklyHours", "Most hours in a week", 1, 100, 1], ["overtimeFactor", "Overtime rate (times hourly pay)", 1, 4, 0.05]] as const).map(([key, label, min, max, step]) => <Field key={key} label={label}><input id={`rule-${key}`} type="number" min={min} max={max} step={step} disabled={!change} value={rules[key]} onChange={(e) => setRules({ ...rules, [key]: Number(e.target.value) })} required /></Field>)}</div>{change && <button>Save rules</button>}</form></section>
    {edit && <Drawer title={edit.id ? `Edit ${edit.name}` : "Add a shift type"} onClose={() => setEdit(null)}><form onSubmit={(e) => { e.preventDefault(); if (bad || same) return; dispatch({ type: "saveShiftType", shiftType: edit }); toast("Shift type saved"); setEdit(null); }}>
      <Field label="Name"><input id="type-name" value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} required /></Field>
      <div className="two"><Field label="Starts"><input id="type-start" type="time" value={edit.start} onChange={(e) => setEdit({ ...edit, start: e.target.value })} required /></Field><Field label="Ends"><input id="type-end" type="time" value={edit.end} onChange={(e) => setEdit({ ...edit, end: e.target.value })} required /></Field><Field label="Break (minutes)"><input id="type-break" type="number" min="0" max="240" value={edit.breakMinutes} onChange={(e) => setEdit({ ...edit, breakMinutes: Number(e.target.value) })} required /></Field></div>
      {same && <Notice tone="alert">A shift type with this name already exists.</Notice>}<button disabled={Boolean(bad || same)}>Save</button></form></Drawer>}
  </>;
}

function Rotation() {
  const { state, dispatch } = useStore();
  const employees = useVisibleEmployees();
  const weeks = ["28 Dec to 2 Jan", "4 to 9 Jan", "11 to 16 Jan", "18 to 23 Jan"];
  const hours: Record<string, string> = { Day: "06:00 to 14:00", Afternoon: "14:00 to 22:00", Night: "22:00 to 06:00", Rest: "No work" };
  return <>
    <p>The general pattern for each team. The Schedule holds the actual shifts, and is planned separately.</p>
    <div className="scroll"><table className="roster">
      <thead><tr><th>Team</th>{weeks.map((w) => <th key={w}>{w}</th>)}</tr></thead>
      <tbody>{TEAMS.map((t) => <tr key={t}><td><b>{t}</b><small>{plural(employees.filter((w) => w.team === t && w.status === "Active").length, "person", "people")}</small></td>
        {state.rotation[t].map((s, i) => <td key={i}><select id={`shift-${t.slice(-1)}-${i}`} className={`shift ${s}`} aria-label={`${t}, ${weeks[i]}`} disabled={!may(state, "Set shifts")} value={s} onChange={(e) => dispatch({ type: "setShift", team: t, week: i, shift: e.target.value })}>{Object.keys(hours).map((h) => <option key={h}>{h}</option>)}</select><small>{hours[s]}</small></td>)}</tr>)}</tbody>
    </table></div>
    {weeks.map((w, i) => ["Day", "Afternoon", "Night"].filter((s) => !TEAMS.some((t) => state.rotation[t][i] === s)).map((s) => <Notice key={w + s} tone="alert">No team covers the {s.toLowerCase()} shift from {w}.</Notice>))}
  </>;
}

/** An employee's own shifts, and swaps with colleagues. */
export function MyShifts({ employee }: { employee: Employee }) {
  const { state, dispatch } = useStore();
  const text = useSwapText();
  const [swapping, setSwapping] = useState<Shift | null>(null);
  const mine = state.shifts.filter((s) => s.date >= TODAY && s.people.some((p) => p.employeeId === employee.id)).sort((a, b) => `${a.date}${a.start}`.localeCompare(`${b.date}${b.start}`));
  const own = (s: Shift) => s.people.find((p) => p.employeeId === employee.id)!;
  const swaps = state.swaps.filter((s) => s.employeeId === employee.id || (s.withEmployeeId === employee.id && s.status !== "Withdrawn"));
  const busy = (s: Shift) => state.swaps.some((w) => w.status.startsWith("Waiting") && ((w.shiftId === s.id && w.employeeId === employee.id) || (w.withShiftId === s.id && w.withEmployeeId === employee.id)));
  return <>
    <section><h2>My coming shifts</h2><DataTable rows={mine} keyOf={(s) => s.id} empty="You have no planned shifts." columns={[
      { head: "Shift", cell: (s) => <b>{s.name}</b> }, { head: "Date", cell: (s) => showDate(s.date) }, { head: "Time", cell: (s) => `${s.start} to ${s.end}` }, { head: "Where", cell: (s) => <>{s.site}<small>{s.department}</small></> },
      { head: "Status", cell: (s) => (own(s).status === "Absent" ? <Badge tone="alert">Absent</Badge> : busy(s) ? <Badge tone="wait">Swap waiting</Badge> : own(s).coverFor ? <Badge tone="good">Cover shift</Badge> : <Badge>Planned</Badge>) },
      { head: "", cell: (s) => own(s).status === "Planned" && !own(s).coverFor && !busy(s) && <button className="quiet" onClick={() => setSwapping(s)}>Ask to swap</button> },
    ]} /></section>
    <section><h2>My swaps</h2><DataTable rows={swaps} keyOf={(s) => s.id} empty="No swaps yet." columns={[
      { head: "Swap", cell: (s) => <><b>{s.employeeId === employee.id ? `With ${text(s).two}` : `${text(s).one} asks you`}</b><small>{s.reason}</small></> },
      { head: "You give up", cell: (s) => (s.employeeId === employee.id ? text(s).a : text(s).b) }, { head: "You take", cell: (s) => (s.employeeId === employee.id ? text(s).b : text(s).a) }, { head: "Status", cell: (s) => <Badge tone={swapTone(s)}>{s.status}</Badge> },
      { head: "", cell: (s) => (s.withEmployeeId === employee.id && s.status === "Waiting for colleague" ? <span className="actions"><button className="quiet" onClick={() => dispatch({ type: "answerSwap", id: s.id, yes: false })}>Decline</button><button onClick={() => dispatch({ type: "answerSwap", id: s.id, yes: true })}>Accept</button></span> : s.employeeId === employee.id && s.status.startsWith("Waiting") && <button className="quiet" onClick={() => dispatch({ type: "withdrawSwap", id: s.id })}>Withdraw</button>) },
    ]} /></section>
    {swapping && <SwapForm employee={employee} shift={swapping} onClose={() => setSwapping(null)} />}
  </>;
}

function SwapForm({ employee, shift, onClose }: { employee: Employee; shift: Shift; onClose: () => void }) {
  const { state, dispatch, employeeById } = useStore();
  const toast = useToast();
  const c = useContextOf();
  const [other, setOther] = useState("");
  const [colleague, setColleague] = useState("");
  const [reason, setReason] = useState("");
  const options = useMemo(() => state.shifts.filter((s) => s.id !== shift.id && s.date >= TODAY && s.site === shift.site && s.department === shift.department).map((s) => ({ s, people: planned(s).filter((p) => !p.coverFor && p.employeeId !== employee.id && !swapProblem(c, state.shifts, { shiftId: shift.id, employeeId: employee.id, withShiftId: s.id, withEmployeeId: p.employeeId }, (id) => employeeById.get(id))) })).filter((o) => o.people.length).sort((a, b) => `${a.s.date}${a.s.start}`.localeCompare(`${b.s.date}${b.s.start}`)), [state.shifts, c, shift, employee.id, employeeById]);
  const people = options.find((o) => o.s.id === other)?.people ?? [];
  return <Drawer title="Ask to swap a shift" onClose={onClose}><form onSubmit={(e) => { e.preventDefault(); dispatch({ type: "askSwap", swap: { shiftId: shift.id, employeeId: employee.id, withShiftId: other, withEmployeeId: colleague, reason } }); toast(`Sent to ${employeeById.get(colleague)?.name}`); onClose(); }}>
    <p>You give up <b>{describe(shift)}</b>.</p>
    {options.length ? <><Field label="Shift you want"><select id="swap-shift" value={other} onChange={(e) => { setOther(e.target.value); setColleague(""); }} required><option value="">Choose a shift</option>{options.map(({ s }) => <option key={s.id} value={s.id}>{describe(s)}</option>)}</select></Field>
      <Field label="Colleague" hint="Only people who are free to swap"><select id="swap-person" disabled={!other} value={colleague} onChange={(e) => setColleague(e.target.value)} required><option value="">Choose a colleague</option>{people.map((p) => <option key={p.employeeId} value={p.employeeId}>{employeeById.get(p.employeeId)?.name}</option>)}</select></Field>
      <Field label="Reason"><input id="swap-reason" value={reason} onChange={(e) => setReason(e.target.value)} required /></Field><Notice>Your colleague accepts first, then the manager approves. Until then, both of you keep your own shift.</Notice><button disabled={!other || !colleague || !reason.trim()}>Send request</button></> : <p className="empty">Nobody in your department can swap this shift.</p>}
  </form></Drawer>;
}
