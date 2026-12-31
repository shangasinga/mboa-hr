/** Questions for the payroll specialist, kept beside the screen they are about. Ids must not change. */
export const APP_VERSION = "2026.12-employee-week";
export const QUESTIONS: Record<string, { screen: string; items: [id: string, text: string][] }> = {
  home: { screen: "Overview", items: [
    ["home-order", "Is this the real order of work at month end? What is missing?"],
    ["home-dates", "Which other deadlines should appear here?"],
  ] },
  employees: { screen: "Employees", items: [
    ["workers-fields", "Which details do you need before you can pay someone for the first time?"],
    ["workers-pay", "Salary now has basic, housing, transport and other components. Which components and statutory bases does HR use today?"],
    ["workers-same", "How do factories treat casuals and graduates differently in payroll?"],
  ] },
  exits: { screen: "Exits", items: [
    ["exits-pay", "How is someone paid when they leave without notice after a few days?"],
    ["exits-hold", "What do you check before releasing final pay?"],
  ] },
  performance: { screen: "Yearly performance", items: [
    ["perf-who", "Casuals have no yearly review here. Do factories review graduates and fixed-term staff?"],
    ["perf-how", "How are ratings decided today, and do they affect pay?"],
  ] },
  compensation: { screen: "Compensation", items: [
    ["comp-grades", "Do factories use pay grades, or does the CEO decide each amount?"],
    ["comp-raises", "When are raises given, and who approves them?"],
  ] },
  chart: { screen: "Org chart", items: [["chart-lines", "Do casuals report to a supervisor by name, or only to a team or shift?"]] },
  letters: { screen: "Letters", items: [
    ["letters-kinds", "Which letters do factories give, and who signs them?"],
    ["letters-casual", "Do casuals receive an employment letter?"],
  ] },
  approvals: { screen: "Approvals", items: [["appr-steps", "Who must approve leave, a pay change and an exit? In what order?"]] },
  shifts: { screen: "Shifts", items: [
    ["shifts-fill", "Try filling a vacant shift in By employee. What slowed you down compared with your spreadsheet?"],
    ["shifts-cover", "In By shift, mark someone absent and choose cover. What else would you check before assigning a replacement?"],
    ["shifts-load", "Which hours, rest or conflict warnings were missing or inaccurate?"],
    ["shifts-pay", "Do night or weekend shifts change pay? How?"],
  ] },
  leave: { screen: "Leave", items: [
    ["leave-casual", "Do casuals receive paid leave or sick pay in practice?"],
    ["leave-half", "Can employees take half a day of leave? For which types?"],
    ["leave-days", "How many days do factories give for paternity, marriage and bereavement leave?"],
    ["leave-maternity", "Is maternity leave paid in full or at half pay?"],
    ["leave-carry", "How many unused days carry over, until when, and can the rest be cancelled or paid?"],
    ["leave-sick", "What happens to pay after the 12 sick days are used?"],
  ] },
  inputs: { screen: "Monthly payroll inputs", items: [
    ["att-absent", "What payable-day denominator should apply to monthly casual and white-collar staff?"],
    ["att-late", "Which monthly unpaid-day, half-pay-day and exception totals does HR already have available?"],
  ] },
  extras: { screen: "Overtime and extras", items: [
    ["extras-cash", "How do you record overtime paid in petty cash today, and is PAYE deducted on it?"],
    ["extras-other", "Which other additions and deductions are common?"],
  ] },
  payroll: { screen: "Payroll", items: [
    ["pay-minimum", "Casuals often earn ₦30,000. How do employers and auditors treat pay below ₦70,000?"],
    ["pay-paye", "PAYE here uses the month × 12. Do you use this method, or a running total through the year?"],
    ["pay-pension", "Is pension deducted from casuals in practice? On which amount?"],
    ["pay-third", "Do PAYE and pension count towards the one-third limit on deductions?"],
    ["pay-checks", "Which checks do you run before approving a payroll?"],
  ] },
  files: { screen: "Payment files", items: [
    ["files-layout", "Which columns do banks, states and pension platforms ask for?"],
    ["files-base", "Do NSITF and ITF include overtime paid in cash? When are they due?"],
  ] },
  payslips: { screen: "Payslips", items: [["slips-lines", "What must a payslip show? How do employees receive it?"]] },
  reports: { screen: "Reports", items: [["reports-need", "Which reports do owners and auditors ask for?"]] },
  settings: { screen: "Settings", items: [["settings-approve", "Who prepares and who approves payroll in the factories you know?"]] },
};

export const ALL_QUESTIONS = Object.values(QUESTIONS).flatMap((set) => set.items);
export const QUESTION_IDS = [...ALL_QUESTIONS.map(([id]) => id), "other"];
export const MODULES = Object.keys(QUESTIONS);
export const ANSWER_LIMIT = 4000;
