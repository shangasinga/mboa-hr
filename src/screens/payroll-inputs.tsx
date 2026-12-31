import { useState } from "react";
import { PERIOD } from "../data/dates";
import { makePendingInputs } from "../data/seed";
import { checkMonthlyInputs, emptyInput, MAX_CSV_BYTES, MAX_INPUT_ROWS, parseCsv, toCsv, type PayrollInputRow } from "../payroll/inputs";
import { fromMajor } from "../payroll/money";
import { may } from "../state/permissions";
import { useStore } from "../state/store";
import { saveFile } from "../ui/files";
import { DataTable, Field, Notice, Page, count, money, plural, useToast } from "../ui/kit";

const COLUMNS = ["employee_id", "period", "unpaid_days", "half_pay_days", "overtime_payroll", "overtime_cash", "bonus", "advance_repayment", "notice_pay", "accrued_leave_pay", "termination_compensation", "reason"] as const;
const TEMPLATE = toCsv([[...COLUMNS], ["KM-00002", PERIOD.key, "1", "0", "5000", "0", "0", "0", "0", "0", "0", "One unpaid day and approved weekend overtime"]]);
const moneyCell = (value: string) => {
  if (!value.trim()) return 0;
  const number = Number(value);
  return Number.isFinite(number) ? fromMajor(number) : Number.NaN;
};
const plain = (value: string) => value.toLowerCase().replace(/[^a-z]/g, "");
const amounts = [
  ["overtimeOnPayroll", "Overtime with salary"], ["overtimeInCash", "Cash overtime"],
  ["bonus", "Bonus"], ["advanceRepayment", "Advance repayment"], ["noticePay", "Notice pay"],
  ["accruedLeavePay", "Accrued leave pay"], ["terminationCompensation", "Termination compensation"],
] as const;

function ManualException({ cancel }: { cancel: () => void }) {
  const { state, dispatch, employeeById } = useStore();
  const [error, setError] = useState("");
  return <section><h2>Monthly exception · {PERIOD.label}</h2>
    <form onSubmit={(event) => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      const value = (key: string) => String(data.get(key) ?? "").trim();
      const row = emptyInput(value("employee").toUpperCase(), PERIOD.key, 1);
      row.unpaidDays = Number(value("unpaidDays"));
      row.halfPayDays = Number(value("halfPayDays"));
      row.note = value("reason");
      for (const [key] of amounts) row[key] = moneyCell(value(key));
      const [issue] = checkMonthlyInputs([row], employeeById, PERIOD, state.inputs).issues;
      if (issue) return setError(`${issue.kind}. ${issue.help}`);
      if (!row.unpaidDays && !row.halfPayDays && !amounts.some(([key]) => row[key])) return setError("Enter at least one day adjustment or amount.");
      dispatch({ type: "loadInputs", name: `Manual exception · ${row.employeeId}`, rows: [row] });
      cancel();
    }}>
      <div className="two">
        <Field label="Employee"><input name="employee" list="monthly-employees" placeholder="Name or ID" required /></Field>
        <datalist id="monthly-employees">{state.employees.map((employee) => <option key={employee.id} value={employee.id}>{employee.name}</option>)}</datalist>
        <Field label="Unpaid days"><input name="unpaidDays" type="number" min="0" step="0.5" placeholder="0" /></Field>
        <Field label="Half-pay days"><input name="halfPayDays" type="number" min="0" step="0.5" placeholder="0" /></Field>
      </div>
      <details><summary>Overtime, extras and final pay (₦)</summary>
        <div className="two">{amounts.map(([key, label]) => <Field key={key} label={label}><input name={key} type="number" min="0" step="0.01" placeholder="0.00" /></Field>)}</div>
      </details>
      <Field label="Reason"><input name="reason" required /></Field>
      {error && <Notice tone="alert">{error}</Notice>}
      <div className="actions end"><button className="quiet" type="button" onClick={cancel}>Cancel</button><button>Check exception</button></div>
    </form>
  </section>;
}

export function PayrollInputs() {
  const { state, dispatch, employeeById } = useStore();
  const toast = useToast();
  const [manual, setManual] = useState(false);
  const [file, setFile] = useState<{ name: string; rows: PayrollInputRow[] } | null>(null);
  const upload = may(state, "Upload payroll inputs");
  const approve = may(state, "Approve payroll inputs");
  const closed = ["Approved", "Locked"].includes(state.run.status);
  const pending = state.pending;

  const read = async (selected?: File) => {
    if (!selected) return;
    if (!/\.csv$/i.test(selected.name)) return toast("Choose a CSV file.");
    if (selected.size > MAX_CSV_BYTES) return toast("The file is too large. Split it into files under 2 MB.");
    const [head, ...body] = parseCsv(await selected.text());
    if (!head || !body.length) return toast("The file has no data rows.");
    if (body.length > MAX_INPUT_ROWS) return toast(`A file can contain at most ${count(MAX_INPUT_ROWS)} rows.`);
    const columns = Object.fromEntries(COLUMNS.map((name) => [name, head.findIndex((value) => plain(value) === plain(name))])) as Record<(typeof COLUMNS)[number], number>;
    const missing = COLUMNS.filter((name) => columns[name] < 0);
    if (missing.length) return toast(`Missing headings: ${missing.join(", ")}`);
    const cell = (row: string[], name: (typeof COLUMNS)[number]) => row[columns[name]] ?? "";
    const rows = body.map((values, index) => ({
      ...emptyInput(cell(values, "employee_id"), cell(values, "period"), index + 2, selected.name),
      unpaidDays: Number(cell(values, "unpaid_days") || 0),
      halfPayDays: Number(cell(values, "half_pay_days") || 0),
      overtimeOnPayroll: moneyCell(cell(values, "overtime_payroll")),
      overtimeInCash: moneyCell(cell(values, "overtime_cash")),
      bonus: moneyCell(cell(values, "bonus")),
      advanceRepayment: moneyCell(cell(values, "advance_repayment")),
      noticePay: moneyCell(cell(values, "notice_pay")),
      accruedLeavePay: moneyCell(cell(values, "accrued_leave_pay")),
      terminationCompensation: moneyCell(cell(values, "termination_compensation")),
      note: cell(values, "reason"),
    }));
    setFile({ name: selected.name, rows });
  };

  return (
    <Page title="Monthly inputs" intro={`${PERIOD.label}. Normal monthly salary is the default; add only exceptions and confirm the complete set.`}
      actions={<button className="quiet" onClick={async () => toast(await saveFile("monthly-payroll-inputs-template.csv", TEMPLATE))}>Get the template</button>}>
      <Notice>This pilot is not a daily attendance system. Unpaid days and half-pay days are monthly totals. Approved leave is included automatically at calculation.</Notice>
      {pending && <section>
        <h2>{pending.name}</h2>
        <dl className="facts"><div><dt>Rows submitted</dt><dd>{count(pending.rows)}</dd></div><div><dt>Ready</dt><dd>{count(pending.good.length)}</dd></div><div className={pending.issues.length ? "hot" : ""}><dt>Need a decision</dt><dd>{count(pending.issues.length)}</dd></div><div><dt>Left out</dt><dd>{count(pending.skipped)}</dd></div></dl>
        {pending.good.length === 1 && pending.good.map((row) => <div key={row.id}>
          <b>{employeeById.get(row.employeeId)?.name} · {row.employeeId}</b>
          <p>Unpaid days: {row.unpaidDays} · Half-pay days: {row.halfPayDays}</p>
          {amounts.map(([key, label]) => row[key] > 0 && <p key={key}>{label}: {money(row[key])}</p>)}
          <p>{row.note}</p>
        </div>)}
        {pending.issues.length > 0 && <DataTable rows={pending.issues} keyOf={(issue) => String(issue.row.line)} empty="" columns={[
          { head: "Row", num: true, cell: (issue) => count(issue.row.line) },
          { head: "Employee", cell: (issue) => <><b>{employeeById.get(issue.row.employeeId)?.name ?? "Unknown"}</b><small>{issue.row.employeeId}</small></> },
          { head: "Problem", cell: (issue) => <><b>{issue.kind}</b><small>{issue.help}</small></> },
          { head: "Decision", cell: (issue) => <button className="quiet" onClick={() => dispatch({ type: "skipInput", line: issue.row.line })}>Leave out</button> },
        ]} />}
        <div className="actions end">
          {upload && <button className="quiet" onClick={() => dispatch({ type: "discardInputs" })}>Discard pending inputs</button>}
          {pending.issues.length > 1 && <button className="quiet" onClick={() => dispatch({ type: "skipAllInputIssues" })}>Leave out all {pending.issues.length} invalid rows</button>}
          <button disabled={!approve || pending.issues.length > 0 || !pending.good.length || closed} onClick={() => dispatch({ type: "approveInputs" })}>Approve and confirm inputs</button>
        </div>
      </section>}

      {file && <section><h2>Check {file.name}</h2><p>{plural(file.rows.length, "row")} will be checked against employee IDs, period, duplicates, amounts and scheduled days.</p><div className="actions"><button className="quiet" onClick={() => setFile(null)}>Cancel</button><button onClick={() => { dispatch({ type: "loadInputs", name: file.name, rows: file.rows }); setFile(null); }}>Check rows</button></div></section>}

      {upload && !pending && !file && !closed && (manual ? <ManualException cancel={() => setManual(false)} /> : <section>
        <div className="actions"><h2>Monthly exceptions</h2><button onClick={() => setManual(true)}>Add manually</button></div>
        <label className="drop" onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); void read(event.dataTransfer.files[0]); }}><b>Drop a CSV file here, or choose one</b><span>One row per employee. All monetary values are in naira; the engine converts them to kobo.</span><input id="monthly-input-file" type="file" accept=".csv,text/csv" onChange={(event) => void read(event.target.files?.[0])} /></label>
        <button className="quiet" onClick={() => dispatch({ type: "loadInputs", name: "sample-monthly-inputs.csv", rows: makePendingInputs(state.employees) })}>Use the sample file</button>
      </section>)}

      {!pending && !state.inputConfirmed && !closed && <Notice tone="alert"><b>Inputs are not confirmed.</b> Review the current adjustments, then confirm before calculating. {approve && <button className="link" onClick={() => dispatch({ type: "confirmInputs" })}>Confirm current inputs</button>}</Notice>}
      {state.inputConfirmed && !closed && <Notice><b>{PERIOD.label} inputs are confirmed.</b> Any later payroll-affecting change requires confirmation and recalculation.</Notice>}

      <section><h2>Current employee adjustments</h2><DataTable rows={state.inputs.filter((row) => row.period === PERIOD.key)} keyOf={(row) => row.id} empty="No exceptions; normal monthly salary applies." columns={[
        { head: "Employee", cell: (row) => <><b>{employeeById.get(row.employeeId)?.name ?? row.employeeId}</b><small>{row.note || "No reason supplied"}</small></> },
        { head: "Unpaid / half-pay days", num: true, cell: (row) => `${row.unpaidDays} / ${row.halfPayDays}` },
        { head: "Additions", num: true, cell: (row) => money(row.overtimeOnPayroll + row.overtimeInCash + row.bonus + row.noticePay + row.accruedLeavePay + row.terminationCompensation) },
        { head: "Advance recovery", num: true, cell: (row) => money(row.advanceRepayment) },
        { head: "Source", cell: (row) => row.source },
      ]} /></section>

      <section><h2>Approved inputs</h2><DataTable rows={state.inputBatches} keyOf={(batch) => batch.name + batch.period} empty="None yet." columns={[
        { head: "Source", cell: (batch) => batch.name }, { head: "Period", cell: (batch) => batch.period }, { head: "Rows", num: true, cell: (batch) => count(batch.rows) }, { head: "Approved by", cell: (batch) => employeeById.get(batch.by)?.name ?? batch.by },
      ]} /></section>
    </Page>
  );
}
