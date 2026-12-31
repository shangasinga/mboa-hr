import { useState, type ReactNode } from "react";
import { COMPANY } from "../data/seed";
import { totalSalary } from "../data/types";
import { may } from "../state/permissions";
import type { PayLine } from "../state/payrun";
import { useStore } from "../state/store";
import { canPrint } from "../ui/files";
import { Field, Notice, Page, count, go, money } from "../ui/kit";

/** Shows how each figure was reached and the opening/closing YTD record. */
export function PayTrace({ line }: { line: PayLine }) {
  const steps: [string, ReactNode, number, string?][] = [
    ["Pay for days worked", <>{money(totalSalary(line.employee.salary))} × {line.daysPayable} ÷ {line.workingDays} working days</>, line.fixedPay],
    ...(line.overtime ? [["Overtime", "Approved monthly amount", line.overtime] as [string, ReactNode, number]] : []),
    ...(line.bonus ? [["Bonus", "Approved monthly amount", line.bonus] as [string, ReactNode, number]] : []),
    ...(line.noticePay + line.accruedLeavePay ? [["Notice and accrued leave", "Final-dues items", line.noticePay + line.accruedLeavePay] as [string, ReactNode, number]] : []),
    ...(line.terminationCompensation ? [["Termination compensation", "Separately identified for tax treatment", line.terminationCompensation] as [string, ReactNode, number]] : []),
    ["Pension", line.pension ? <>8% of basic, housing and transport: {money(line.pensionBase)}</> : "Not eligible under the employee's explicit pension setting", -line.pension, "Pension Reform Act, s.4; prototype rulebook"],
    ...(line.nhf ? [["Housing fund (NHF)", <>2.5% of basic salary: {money(line.nhfBase)}</>, -line.nhf] as [string, ReactNode, number]] : []),
    ["PAYE", line.minimumWageExempt ? "None under the prototype minimum-wage exemption" : <>Monthly annualisation: yearly taxable pay {money(line.yearlyChargeable)}{line.rentRelief > 0 && <> after {money(line.rentRelief)} rent relief</>}, taxed in bands, ÷ 12{line.payeOnOvertime > 0 && <>, plus {money(line.payeOnOvertime)} on additions</>}</>, -line.paye, "Nigeria Tax Act; withholding method requires specialist sign-off"],
    ...(line.otherDeductions ? [["Advance repayment", "Approved recovery", -line.otherDeductions] as [string, ReactNode, number]] : []),
  ];
  const cash = line.net - line.bankTransfer;
  return (
    <div className="trace">
      <ol>{steps.map(([name, how, amount, source]) => <li key={name}><div><b>{name}</b><span>{how}</span>{source && <small>{source}</small>}</div><b className="num">{amount < 0 ? `− ${money(-amount)}` : money(Math.abs(amount))}</b></li>)}</ol>
      <p className="sum"><span>Net pay</span><b>{money(line.net)}</b></p>
      {cash > 0 && <><p className="line"><span>Already paid in petty cash</span><b>− {money(cash)}</b></p><p className="sum"><span>Bank transfer</span><b>{money(line.bankTransfer)}</b></p></>}
      <h3>Year-to-date after this run</h3><p className="line"><span>Gross</span><b>{money(line.ytdAfter.gross)}</b></p><p className="line"><span>PAYE</span><b>{money(line.ytdAfter.paye)}</b></p><p className="line"><span>Annual reconciliation variance (information only)</span><b>{money(line.annualReconciliationVariance)}</b></p>
      <h3>Paid by the company on top</h3><p className="line"><span>Pension, 10%</span><b>{money(line.employerPension)}</b></p><p className="line"><span>Injury cover (NSITF), 1%</span><b>{money(line.nsitf)}</b></p><p className="line"><span>Training levy (ITF), 1%</span><b>{money(line.itf)}</b></p>
    </div>
  );
}

/** `embedded` leaves out the page heading and search, for use inside someone's own page. */
export function Payslips({ id, embedded }: { id?: string; embedded?: boolean }) {
  const { state } = useStore();
  const [query, setQuery] = useState("");
  const [selectedRun, setSelectedRun] = useState("");
  const companyAccess = may(state, "See company payroll");
  const runs = [state.run, ...state.runHistory].filter((run) => run.lines.length);
  const run = runs.find((candidate) => candidate.id === selectedRun) ?? runs[0];
  const allLines = run?.lines ?? [];
  const lines = companyAccess ? allLines : allLines.filter((line) => line.employee.id === state.user.employeeId);
  const line = lines.find((candidate) => candidate.employee.id === id) ?? (companyAccess && id ? undefined : lines[0]);
  const words = query.toLowerCase().trim();
  const found = words.length > 1 ? lines.filter((candidate) => `${candidate.employee.name} ${candidate.employee.id}`.toLowerCase().includes(words)).slice(0, 8) : [];
  if (!companyAccess && id && id !== state.user.employeeId) return <Page title="Payslips"><Notice>You can only open your own payslips.</Notice></Page>;
  if (!run || !line) return embedded ? <Notice>You have no payslip yet.</Notice> : <Page title="Payslips"><Notice>No captured payslip is available for this selection.</Notice></Page>;
  const body = (
    <>
      <div className="actions"><Field label="Payroll run"><select id="payslip-run" value={run.id} onChange={(event) => setSelectedRun(event.target.value)}>{runs.map((candidate) => <option key={candidate.id} value={candidate.id}>{candidate.period.label}, version {candidate.version}, {candidate.status}</option>)}</select></Field>{canPrint && run.status === "Locked" && <button className="quiet" onClick={() => window.print()}>Print or save as PDF</button>}</div>
      {run.status !== "Locked" && <Notice tone="alert">This payslip is a draft until payroll is locked, so it can't be printed yet.</Notice>}
      <div className={companyAccess && !embedded ? "split slip" : ""}>
        {companyAccess && !embedded && <section><Field label="Find an employee"><input id="slip-search" type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Name or ID" /></Field><ul className="pick">{found.map((candidate) => <li key={candidate.employee.id}><button className="quiet" onClick={() => { go(`payslip-${candidate.employee.id}`); setQuery(""); }}>{candidate.employee.name}<small>{candidate.employee.id}, {candidate.employee.site}</small></button></li>)}</ul></section>}
        <article className="paper payslip-paper"><header><div><b>{COMPANY}</b><span>Payslip, {run.period.label}</span></div><div><b>{line.employee.name}</b><span>{line.employee.id}, {line.employee.role}</span></div></header><PayTrace line={line} /></article>
      </div>
    </>
  );
  if (embedded) return body;
  return <Page title="Payslips" intro={`${count(lines.length)} ${lines.length === 1 ? "payslip" : "payslips"} for ${run.period.label}, version ${run.version}`}>{body}</Page>;
}
