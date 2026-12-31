import { useState, type FormEvent } from "react";
import { PERIOD } from "../data/dates";
import type { Extra, ExtraKind } from "../data/types";
import { fromMajor } from "../payroll/money";
import { ConfirmButton, DataTable, Drawer, Field, Notice, Page, money, useToast } from "../ui/kit";
import { may } from "../state/permissions";
import { useStore } from "../state/store";

const KINDS: ExtraKind[] = ["Overtime, with salary", "Overtime, petty cash", "Bonus", "Advance repayment", "Notice pay", "Accrued leave pay", "Termination compensation"];
const FIELD: Record<ExtraKind, "overtimeOnPayroll" | "overtimeInCash" | "bonus" | "advanceRepayment" | "noticePay" | "accruedLeavePay" | "terminationCompensation"> = {
  "Overtime, with salary": "overtimeOnPayroll", "Overtime, petty cash": "overtimeInCash", Bonus: "bonus",
  "Advance repayment": "advanceRepayment", "Notice pay": "noticePay", "Accrued leave pay": "accruedLeavePay", "Termination compensation": "terminationCompensation",
};

export function Extras() {
  const { state, dispatch, employeeById } = useStore();
  const toast = useToast();
  const [kind, setKind] = useState("");
  const [open, setOpen] = useState(false);
  const closed = ["Approved", "Locked"].includes(state.run.status);
  const edit = may(state, "Enter overtime and extras") && !closed;
  const entries = state.inputs.filter((row) => row.period === PERIOD.key).flatMap((row) => KINDS.filter((name) => row[FIELD[name]] > 0).map((name): Extra => ({ id: row.id, employeeId: row.employeeId, kind: name, amount: row[FIELD[name]], note: row.note, period: row.period })));
  const total = (name: ExtraKind) => entries.filter((entry) => entry.kind === name).reduce((sum, entry) => sum + entry.amount, 0);
  return (
    <Page title="Overtime and extras" intro="Monthly additions and deductions. Each employee has one consolidated monthly input record." actions={edit && <button onClick={() => setOpen(true)}>Add an entry</button>}>
      {closed && <Notice>This run is approved or locked. Start a correction or supplementary run before adding payroll adjustments.</Notice>}
      <dl className="facts">{KINDS.slice(0, 4).map((name) => <div key={name}><dt>{name}</dt><dd>{money(total(name))}</dd></div>)}</dl>
      <div className="filters"><Field label="Show"><select id="extra-kind" value={kind} onChange={(event) => setKind(event.target.value)}><option value="">Everything</option>{KINDS.map((name) => <option key={name}>{name}</option>)}</select></Field></div>
      <DataTable<Extra> key={kind} rows={entries.filter((entry) => !kind || entry.kind === kind)} keyOf={(entry) => `${entry.id}-${entry.kind}`} empty="No entries. Add overtime, a bonus or an advance repayment." columns={[
        { head: "Employee", cell: (entry) => <a href={`#employee-${entry.employeeId}`}><b>{employeeById.get(entry.employeeId)?.name}</b><small>{entry.employeeId}</small></a> },
        { head: "Entry", cell: (entry) => entry.kind }, { head: "Note", cell: (entry) => entry.note }, { head: "Amount", num: true, cell: (entry) => money(entry.amount) },
        ...(edit ? [{ head: "", cell: (entry: Extra) => <ConfirmButton className="quiet" question="This removes every December input for this employee, including unpaid days, not only this entry." yes="Remove all" onConfirm={() => { dispatch({ type: "removeExtra", id: entry.id }); toast("Monthly inputs removed for this employee"); }}>Remove</ConfirmButton> }] : []),
      ]} />
      {open && <AddExtra onClose={() => setOpen(false)} />}
    </Page>
  );
}

function AddExtra({ onClose }: { onClose: () => void }) {
  const { state, dispatch } = useStore();
  const toast = useToast();
  const [query, setQuery] = useState("");
  const [id, setId] = useState("");
  const [kind, setKind] = useState<ExtraKind>(KINDS[0]);
  const words = query.toLowerCase().trim();
  const found = words.length > 1 ? state.employees.filter((employee) => employee.status === "Active" && `${employee.name} ${employee.id}`.toLowerCase().includes(words)).slice(0, 6) : [];
  const save = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>;
    const amount = Number(form.amount);
    if (!Number.isFinite(amount) || amount <= 0 || amount > 1_000_000_000) return toast("Enter a positive, finite amount within the supported limit");
    dispatch({ type: "addExtra", extra: { id: `manual-${state.audit.length + 1}`, employeeId: id, kind, amount: fromMajor(amount), hours: Number(form.hours) || undefined, note: form.note.trim(), period: PERIOD.key } });
    toast("Entry added to the employee's monthly input row");
    onClose();
  };
  return (
    <Drawer title="Add an entry" onClose={onClose}>
      <form onSubmit={save}>
        <Field label="Find the employee"><input id="extra-employee" type="search" value={query} onChange={(event) => { setQuery(event.target.value); setId(""); }} placeholder="Name or ID" /></Field>
        {!id && <ul className="pick">{found.map((employee) => <li key={employee.id}><button type="button" className="quiet" onClick={() => { setId(employee.id); setQuery(`${employee.name} (${employee.id})`); }}>{employee.name}<small>{employee.id}, {employee.site}</small></button></li>)}</ul>}
        <Field label="Entry"><select id="extra-type" value={kind} onChange={(event) => setKind(event.target.value as ExtraKind)}>{KINDS.map((name) => <option key={name}>{name}</option>)}</select></Field>
        {kind === "Overtime, petty cash" && <Notice>The employee already has this money. It is taxed and shown on the payslip, but not sent to the bank again.</Notice>}
        <div className="two"><Field label="Amount (₦)"><input id="extra-amount" name="amount" type="number" min="0.01" max="1000000000" step="0.01" required /></Field><Field label="Hours" hint="Optional"><input id="extra-hours" name="hours" type="number" min="0" step="0.5" /></Field></div>
        <Field label="Reason"><input id="extra-note" name="note" placeholder="Weekend loading" required /></Field>
        <button disabled={!id}>Add entry</button>
      </form>
    </Drawer>
  );
}
