import { useMemo, useState } from "react";
import { csvMoney } from "../payroll/money";
import { toCsv } from "../payroll/inputs";
import { maskedAccount, maskedPensionPin } from "../state/access";
import { bankCsv, newPaymentBatch, paymentInstructions, totals, type PayLine } from "../state/payrun";
import { may } from "../state/permissions";
import { useStore } from "../state/store";
import { saveFile } from "../ui/files";
import { Badge, ConfirmButton, DataTable, Field, Notice, Page, count, money, useToast } from "../ui/kit";

interface PayFile { id: string; name: string; due: string; head: string[]; rows: string[][]; total: number; note?: string }
const HEADINGS: Record<string, string> = { employee_id: "Employee ID", tax_id: "Tax ID", paye: "PAYE", gross_ytd: "Gross, year to date", paye_ytd: "PAYE, year to date", employee_8: "Employee, 8%", company_10: "Company, 10%", nhf: "NHF", nsitf_1: "NSITF, 1%", itf_1: "ITF, 1%" };
/** The CSV keeps its technical headings; people read these on screen. */
const headingOf = (head: string) => HEADINGS[head] ?? head[0].toUpperCase() + head.slice(1).replace(/_/g, " ");
const sum = (lines: PayLine[], select: (line: PayLine) => number) => lines.reduce((total, line) => total + select(line), 0);

function statutoryFiles(lines: PayLine[]): PayFile[] {
  const who = (line: PayLine) => [line.employee.id, line.employee.name];
  const taxed = [...new Map(lines.filter((line) => line.paye > 0).map((line) => [line.employee.taxResident ? `${line.employee.residenceState} State` : "Nigeria Revenue Service", null])).keys()];
  const pension = lines.filter((line) => line.pension > 0);
  const nhf = lines.filter((line) => line.nhf > 0);
  const total = totals(lines);
  return [
    ...taxed.map((name): PayFile => {
      const selected = lines.filter((line) => (line.employee.taxResident ? `${line.employee.residenceState} State` : "Nigeria Revenue Service") === name);
      return { id: `paye-${name}`, name: `PAYE, ${name}`, due: "Review statutory calendar", head: ["employee_id", "name", "tax_id", "gross_pay", "pension", "paye", "gross_ytd", "paye_ytd"], rows: selected.map((line) => [...who(line), line.employee.taxId ?? "MISSING", csvMoney(line.gross), csvMoney(line.pension), csvMoney(line.paye), csvMoney(line.ytdAfter.gross), csvMoney(line.ytdAfter.paye)]), total: sum(selected, (line) => line.paye), note: "Current-period and cumulative year-to-date records." };
    }),
    { id: "pension", name: "Pension", due: "Review statutory calendar", head: ["employee_id", "name", "administrator", "pension_number", "employee_8", "company_10"], rows: pension.map((line) => [...who(line), line.employee.pensionAdmin ?? "MISSING", line.employee.pensionPin ?? "MISSING", csvMoney(line.pension), csvMoney(line.employerPension)]), total: total.pension + total.employerPension, note: `${count(pension.filter((line) => !line.employee.pensionPin).length)} pension records need attention.` },
    { id: "nhf", name: "Housing fund (NHF)", due: "Review statutory calendar", head: ["employee_id", "name", "basic_salary", "nhf"], rows: nhf.map((line) => [...who(line), csvMoney(line.nhfBase), csvMoney(line.nhf)]), total: sum(nhf, (line) => line.nhf), note: "Calculated on basic salary for employees with explicit NHF participation." },
    { id: "nsitf", name: "Injury cover (NSITF)", due: "Review statutory calendar", head: ["employee_id", "name", "gross_pay", "nsitf_1"], rows: lines.map((line) => [...who(line), csvMoney(line.gross), csvMoney(line.nsitf)]), total: total.nsitf },
    { id: "itf", name: "Training levy (ITF)", due: "Review statutory calendar", head: ["employee_id", "name", "gross_pay", "itf_1"], rows: lines.map((line) => [...who(line), csvMoney(line.gross), csvMoney(line.itf)]), total: total.itf, note: "Employer liability set aside in the prototype." },
  ];
}

export function Files() {
  const { state, dispatch } = useStore();
  const toast = useToast();
  const [selectedRun, setSelectedRun] = useState("");
  const [open, setOpen] = useState("bank");
  const runs = [state.run, ...state.runHistory].filter((run) => run.lines.length && ["Approved", "Locked", "Superseded"].includes(run.status));
  const run = runs.find((candidate) => candidate.id === selectedRun) ?? runs[0];
  const files = useMemo(() => statutoryFiles(run?.lines ?? []), [run]);
  const file = open === "bank" ? undefined : files.find((candidate) => candidate.id === open) ?? files[0];
  const download = may(state, "Download payment files");
  if (!run) return <Page title="Payment files"><Notice>No approved or locked payroll snapshot is available.</Notice></Page>;
  const isCurrent = run.id === state.run.id;
  const batches = isCurrent ? state.run.paymentBatches : run.paymentBatches;
  const activeBatch = batches.find((batch) => ["Exported", "Sent"].includes(batch.status));
  const instructions = paymentInstructions(run, state.employees);

  const downloadFile = async (selected: PayFile) => {
    const rows = selected.id === "pension" ? selected.rows.map((row) => row.map((value, index) => index === 3 && !download ? "Restricted" : value)) : selected.rows;
    toast(await saveFile(`${selected.id.toLowerCase().replace(/[^a-z]+/g, "-")}-${run.period.key}-v${run.version}.csv`, toCsv([selected.head, ...rows]), { mime: "text/csv", sensitive: true }));
  };
  const createBankFile = async () => {
    const batch = newPaymentBatch(run, state.employees, state.user.employeeId, new Date().toISOString());
    const csv = bankCsv(run, state.employees, batch);
    dispatch({ type: "recordPaymentBatch" });
    toast(await saveFile(batch.filename, toCsv([csv.head, ...csv.rows]), { mime: "text/csv", sensitive: true }));
  };
  const downloadExistingBank = async () => {
    if (!activeBatch) return;
    const csv = bankCsv(run, state.employees, activeBatch);
    toast(await saveFile(activeBatch.filename, toCsv([csv.head, ...csv.rows]), { mime: "text/csv", sensitive: true }));
  };

  return (
    <Page title="Payment files" intro={`${run.period.label}, version ${run.version}. ${run.status}.`}>
      <Notice>The pilot creates review files only. It does not send money or statutory returns. Bank files use current verified payment instructions; statutory files use the locked payroll snapshot.</Notice>
      <Field label="Payroll run"><select id="file-run" value={run.id} onChange={(event) => setSelectedRun(event.target.value)}>{runs.map((candidate) => <option key={candidate.id} value={candidate.id}>{candidate.period.label}, version {candidate.version}, {candidate.status}</option>)}</select></Field>
      <div className="split files"><ul className="picker">
        <li><button aria-pressed={open === "bank"} onClick={() => setOpen("bank")}><b>Bank payments</b><span>{money(instructions.filter((row) => !row.held).reduce((sum, row) => sum + row.amount, 0))}</span><small>Versioned payment batches</small></button></li>
        {files.map((candidate) => <li key={candidate.id}><button aria-pressed={file === candidate} onClick={() => setOpen(candidate.id)}><b>{candidate.name}</b><span>{money(candidate.total)}</span><small>{run.remittances[candidate.id] === "Remitted" ? "✓ Remitted" : candidate.due}</small></button></li>)}
      </ul><section>
        {open === "bank" ? <>
          <header className="page-head small"><div><h2>Bank payments</h2><p>{count(instructions.filter((row) => !row.held).length)} payable people. Missing, unverified or held instructions are excluded.</p></div><div className="actions">
            {download && isCurrent && run.status === "Locked" && activeBatch?.status === "Exported" && <button onClick={() => void downloadExistingBank()}>Download current CSV</button>}
            {download && isCurrent && run.status === "Locked" && !activeBatch && !batches.some((batch) => batch.status === "Paid") && <button onClick={() => void createBankFile()}>Create bank CSV</button>}
          </div></header>
          {!download && <Notice>Your role can see masked payment previews but cannot access raw bank details or exports.</Notice>}
          <DataTable rows={instructions} keyOf={(row) => row.employee.id} empty="No payable bank instructions." columns={[
            { head: "Employee", cell: (row) => <><b>{row.employee.name}</b><small>{row.employee.id}</small></> },
            { head: "Bank", cell: (row) => row.employee.bank ?? "Missing" },
            { head: "Account", cell: (row) => maskedAccount(state, row.employee) },
            { head: "Amount", num: true, cell: (row) => money(row.amount) },
            { head: "Status", sort: (row) => (row.held ? 0 : 1), cell: (row) => row.held ? <Badge tone="wait">Held or unverified</Badge> : <Badge tone="good">Ready</Badge> },
          ]} />
          <h3>Payment batches</h3><DataTable rows={batches} keyOf={(batch) => batch.id} empty="No bank file created yet." columns={[
            { head: "Batch", cell: (batch) => <><b>{batch.id}</b><small>{batch.filename}</small></> }, { head: "Rows", num: true, cell: (batch) => count(batch.rows) },
            { head: "Total", num: true, cell: (batch) => money(batch.total) }, { head: "Status", cell: (batch) => batch.status },
            { head: "Action", cell: (batch) => isCurrent && download ? <span className="actions">
              {batch.status === "Exported" && <><button className="quiet" onClick={() => dispatch({ type: "setPaymentStatus", id: batch.id, status: "Sent" })}>Mark sent</button><button className="quiet" onClick={() => dispatch({ type: "setPaymentStatus", id: batch.id, status: "Cancelled" })}>Cancel</button></>}
              {batch.status === "Sent" && <><ConfirmButton className="quiet" question="Has the bank confirmed this batch? A paid batch can't be changed back." yes="Mark paid" onConfirm={() => dispatch({ type: "setPaymentStatus", id: batch.id, status: "Paid" })}>Mark paid</ConfirmButton><button className="quiet" onClick={() => dispatch({ type: "setPaymentStatus", id: batch.id, status: "Failed" })}>Mark failed</button></>}
              {batch.status === "Failed" && <button className="quiet" onClick={() => dispatch({ type: "setPaymentStatus", id: batch.id, status: "Cancelled" })}>Close failure</button>}
            </span> : "—" },
          ]} />
        </> : file && <>
          <header className="page-head small"><div><h2>{file.name}</h2><p>{count(file.rows.length)} people. {file.note}</p></div>{download && <button onClick={() => void downloadFile(file)}>Download CSV</button>}</header>
          <DataTable key={file.id} rows={file.rows} keyOf={(row) => row[0]} empty="Nobody is in this file." columns={file.head.map((head, index) => ({ head: headingOf(head), num: /pay|paye|pension$|ytd|employee_8|company_10|nhf|nsitf|itf|salary/.test(head), cell: (row: string[]) => file.id === "pension" && index === 3 ? maskedPensionPin(state, run.lines.find((line) => line.employee.id === row[0])!.employee) : row[index] }))} />
          {isCurrent && run.status === "Locked" && download && run.remittances[file.id] !== "Remitted" && <button className="quiet" onClick={() => dispatch({ type: "markRemitted", kind: file.id })}>Mark remitted in pilot</button>}
        </>}
      </section></div>
    </Page>
  );
}
