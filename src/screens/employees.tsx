import { Fragment, useMemo, useState, type FormEvent } from "react";
import { BANKS, DEPARTMENTS, PENSION_ADMINS, SITES, SITE_LEADS, TEAMS, departmentOf, gradeFor } from "../data/seed";
import { TODAY, daysBetween, isDate, showDate } from "../data/dates";
import { recentHires } from "../core/home";
import { employeeOf } from "../state/approvals";
import { DOCUMENTS, totalSalary, type DocumentName, type Employee, type EmployeeType, type ProfileMetadata, type Salary } from "../data/types";
import { RATINGS } from "../performance/score";
import { levelOf, managersFor } from "../core/people";
import { displayName } from "../core/profile";
import { fromMajor, ngn, toMajor } from "../payroll/money";
import { accountInvitation, normaliseEmail } from "../state/accounts";
import { hireColumns, hireError, hireRows } from "./hire";
import { saveFile } from "../ui/files";
import { Badge, ConfirmButton, count, DataTable, Drawer, Field, Notice, Page, useToast } from "../ui/kit";
import { canSeePay, canSeePrivate } from "../state/access";
import { may, seesOf, type Permission } from "../state/permissions";
import { SeeAs } from "../auth/session";
import { termsOverdue } from "../state/payrun";
import { useStore } from "../state/store";
import { PayChangeForm } from "./compensation";
import { ExitForm } from "./exits";
import { LeaveCards, LeaveForm, LeaveHistory } from "./leave";
import { IssueLetter, Letters, PROFILE_GROUPS, PROFILE_SECTIONS, SECTION_NAMES, ProfileSectionView, Timeline, TransferForm, type ProfileSection } from "./person";

const missing = (w: Employee) => [!w.account && "bank", !w.pensionPin && w.pensionEligible && "pension number", termsOverdue(w) && "written terms", !w.nextOfKin.name && "next of kin"].filter(Boolean) as string[];

/** HR, finance and the CEO see everyone, HR business partners their people, and line managers everyone below them. */
export function useVisibleEmployees(): Employee[] {
  const { state, org } = useStore();
  const sees = seesOf(state), { employeeId } = state.user;
  return useMemo(() => {
    if (sees === "Only themselves") return [];
    if (sees === "Employees assigned to them") return state.employees.filter((e) => e.hrbpId === employeeId);
    if (sees === "Everyone below them") { const below = org.below(employeeId); return state.employees.filter((e) => below.has(e.id) || (e.status === "Left" && Boolean(e.managerId) && (e.managerId === employeeId || below.has(e.managerId!)))); }
    return state.employees;
  }, [state.employees, org, sees, employeeId]);
}

const nextId = (employees: Employee[]) => employees.reduce((last, w) => /^KM-\d+$/.test(w.id) ? Math.max(last, Number(w.id.slice(3))) : last, 0) + 1;
const MAX_MAJOR = 1_000_000_000;
const MAX_MONEY = ngn(MAX_MAJOR);

function moneyValue(value: string, label: string) {
  const major = Number(value);
  if (!value.trim() || !Number.isFinite(major) || major < 0 || major > MAX_MAJOR) throw new Error(`${label} must be a finite amount from ₦0 to ₦1 billion`);
  const amount = fromMajor(major);
  if (!Number.isSafeInteger(amount) || amount > MAX_MONEY) throw new Error(`${label} is too large`);
  return amount;
}

function salaryValue(values: Record<string, string>): Salary {
  for (const key of ["basic", "housing", "transport", "other"]) {
    if (!/^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(values[key])) throw new Error(`Enter ${key} as a naira amount with up to two decimal places`);
  }
  const salary = {
    basic: moneyValue(values.basic, "Basic salary"),
    housing: moneyValue(values.housing, "Housing allowance"),
    transport: moneyValue(values.transport, "Transport allowance"),
    other: moneyValue(values.other, "Other allowance"),
  };
  const total = totalSalary(salary);
  if (!Number.isSafeInteger(total) || total <= 0 || total > MAX_MONEY) throw new Error("Salary components must total more than ₦0 and no more than ₦1 billion");
  return salary;
}

const blank = (startDate: string): Employee => ({
  id: "", companyId: "kolanut-mills", name: "", phone: "", type: "Casual", role: "Not set", site: SITES[0].name, team: TEAMS[0],
  salary: { basic: ngn(1), housing: 0, transport: 0, other: 0 }, startDate, serviceDate: startDate, employmentHistory: [], status: "Active", payOnHold: false,
  nationality: "Nigerian", taxResident: true, taxId: undefined, residenceState: SITES[0].state, writtenTerms: false, pensionEligible: true, groupLifeCovered: false,
  bank: undefined, account: undefined, bankVerifiedAt: undefined, bankVerifiedBy: undefined,
  rent: { yearlyRent: 0, landlord: "", landlordTaxId: "", propertyAddress: "", proof: false }, nhfConsent: false, basis: "Full-time", sex: "Woman",
  birthDate: "", townOfOrigin: "", department: DEPARTMENTS[0], grade: "1 Casual", nextOfKin: { name: "", phone: "" },
  documents: Object.fromEntries(DOCUMENTS.map((d) => [d, false])) as Record<DocumentName, boolean>,
});

const LIST_FILTERS = ["active", "managers", "new", "recent", "missing", "terms", "permits", "foreign", "left"];
const permitDue = (w: Employee) => Boolean(w.permitExpiry) && daysBetween(TODAY, w.permitExpiry!) < 90;

export function Employees({ startWith }: { startWith?: string }) {
  const { state, org } = useStore();
  const all = useVisibleEmployees();
  const [q, setQ] = useState("");
  const [site, setSite] = useState("");
  const [type, setType] = useState("");
  const [department, setDepartment] = useState("");
  const [show, setShow] = useState(startWith && LIST_FILTERS.includes(startWith) ? startWith : "active");
  const [open, setOpen] = useState<"add" | "import" | null>(null);
  const edit = may(state, "Add and edit employees");
  const privateDetails = canSeePrivate(state);
  const rows = useMemo(() => {
    const words = q.toLowerCase().trim();
    const recent = show === "recent" ? new Set(recentHires(all, TODAY, all.length)) : undefined;
    return all.filter((w) =>
      (!words || `${w.name} ${w.id} ${privateDetails ? w.phone : ""}`.toLowerCase().includes(words)) && (!site || w.site === site) && (!type || w.type === type) && (!department || w.department === department) &&
      (show === "left" ? w.status === "Left" : w.status === "Active" && (show !== "missing" || missing(w).length > 0) && (show !== "terms" || termsOverdue(w)) && (show !== "permits" || permitDue(w)) && (!recent || recent.has(w)) && (show !== "foreign" || w.nationality !== "Nigerian") && (show !== "managers" || org.reports(w.id).length > 0) && (show !== "new" || w.startDate >= "2026-12-01")));
  }, [all, q, site, type, department, show, org, privateDetails]);

  return (
    <Page title="Employees" intro={`${count(all.filter((w) => w.status === "Active").length)} active${seesOf(state) === "Everyone below them" ? " in your team and the teams below it" : seesOf(state) === "Employees assigned to them" ? " in your care" : ""}`}
      actions={edit && <><button className="quiet" onClick={() => setOpen("import")}>Import from a file</button><button onClick={() => setOpen("add")}>Add employee</button></>}>
      <div className="filters">
        <Field label="Search"><input id="employee-search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={privateDetails ? "Name, ID or phone" : "Name or ID"} /></Field>
        {<Field label="Site"><select id="employee-site" value={site} onChange={(e) => setSite(e.target.value)}><option value="">All sites</option>{SITES.map((s) => <option key={s.name}>{s.name}</option>)}</select></Field>}
        <Field label="Department"><select id="employee-department" value={department} onChange={(e) => setDepartment(e.target.value)}><option value="">All departments</option>{DEPARTMENTS.map((d) => <option key={d}>{d}</option>)}</select></Field>
        <Field label="Contract type"><select id="employee-type" value={type} onChange={(e) => setType(e.target.value)}><option value="">All types</option><option>Casual</option><option>Contract</option><option>Permanent</option></select></Field>
        <Field label="Show"><select id="employee-show" value={show} onChange={(e) => setShow(e.target.value)}><option value="active">Active</option><option value="managers">Managers</option><option value="new">Started this month</option><option value="recent">Joined in the last 90 days</option>{privateDetails && <><option value="missing">Details missing</option><option value="terms">Written terms overdue</option><option value="permits">Work permit expired or due</option></>}<option value="foreign">Non-Nigerian</option><option value="left">Left</option></select></Field>
      </div>
      <div className="actions"><b>{count(rows.length)} {rows.length === 1 ? "person" : "people"}</b>{(q || site || type || department || show !== "active") && <button className="link" onClick={() => { setQ(""); setSite(""); setType(""); setDepartment(""); setShow("active"); }}>Clear filters</button>}</div>
      <DataTable key={`${q}${site}${type}${department}${show}`} rows={rows} keyOf={(w) => w.id} empty="No employee matches. Clear the search or change a filter."
        columns={[
          { head: "Employee", sort: (w) => w.name, cell: (w) => <a href={`#employee-${w.id}`}><b>{w.name}</b><small>{w.id}</small></a> },
          { head: "Designation", sort: (w) => w.role, cell: (w) => <>{w.role}<small>{w.department}</small></> },
          { head: "Site", sort: (w) => w.site, cell: (w) => w.site },
          { head: "Contract", sort: (w) => w.type, cell: (w) => <>{w.type}<small>{w.basis}</small></> },
          { head: "Level", sort: (w) => levelOf(w, org).number, cell: (w) => levelOf(w, org).number },
          { head: "Line manager", sort: (w) => org.get(w.managerId)?.name ?? "", cell: (w) => org.get(w.managerId)?.name ?? "None" },
          ...(show === "permits" ? [{ head: "Permit ends", sort: (w: Employee) => w.permitExpiry ?? "", cell: (w: Employee) => <span className={w.permitExpiry! < TODAY ? "miss" : ""}>{showDate(w.permitExpiry)}</span> }] : []),
          { head: "Hired", sort: (w) => w.startDate, cell: (w) => <>{showDate(w.startDate)}{w.status === "Left" && <small>Left {showDate(w.exitDate)}</small>}</> },
          ...(privateDetails ? [{ head: "Missing", cell: (w: Employee) => (missing(w).length ? <span className="miss">{missing(w).join(", ")}</span> : "Nothing") }] : []),
        ]} />
      {open === "add" && <AddEmployee onClose={() => setOpen(null)} />}
      {open === "import" && <ImportEmployees onClose={() => setOpen(null)} />}
    </Page>
  );
}

function AddEmployee({ onClose }: { onClose: () => void }) {
  const { state, dispatch, org } = useStore();
  const [siteName, setSiteName] = useState(SITES[0].name);
  const [department, setDepartment] = useState(DEPARTMENTS[0]);
  const leaders = managersFor(state.employees, org, siteName, department, SITE_LEADS[siteName].plant);
  const toast = useToast();
  const [match, setMatch] = useState<Employee | null>(null);
  const [error, setError] = useState("");
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    setMatch(null);
    const personalEmail = normaliseEmail(f.personalEmail);
    const workEmail = normaliseEmail(f.workEmail);
    let salary: Salary;
    try { salary = salaryValue(f); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Enter a valid salary"); return; }
    const site = SITES.find((candidate) => candidate.name === f.site)!;
    const id = `KM-${String(nextId(state.employees)).padStart(5, "0")}`;
    const nationality = f.nationality.trim();
    const employee: Employee = {
      ...blank(f.start), id, name: f.name.trim(), phone: f.phone.trim(), type: f.type as EmployeeType, role: f.role.trim() || "Not set", site: f.site, team: f.team,
      sex: f.sex as Employee["sex"], department: f.department, basis: f.basis as Employee["basis"], managerId: f.manager, hrbpId: SITE_LEADS[f.site].hrbp,
      salary, grade: gradeFor(f.type as EmployeeType, totalSalary(salary)), residenceState: site.state, nationality,
      pensionEligible: Boolean(f.pensionEligible), groupLifeCovered: nationality === "Nigerian" && f.type !== "Casual",
      profile: { contacts: { personal: { email: personalEmail || undefined, mobile: f.phone.trim() || undefined }, work: { email: workEmail || undefined, phone: f.workPhone.trim() || undefined } } },
    };
    const issue = hireError(employee, state.employees, state.users);
    if (issue) {
      setMatch(state.employees.find((w) => w.id === issue.employeeId) ?? null);
      return setError(issue.message);
    }
    dispatch({ type: "addEmployees", employees: [employee] });
    setError("");
    const { invitationChannel, status } = accountInvitation(employee);
    const account = invitationChannel ? `Invited by ${invitationChannel}` : status;
    toast(`${employee.name} added as ${id}. Account: ${account}.`);
    onClose();
  };
  return (
    <Drawer title="Add employee" onClose={onClose}>
      <p>Enter the employee and account details. Bank, pension and tax details can follow.</p>
      <Notice>HR will automatically create one staff account with the default Employee role. Personal email is preferred for the simulated invitation; phone is the SMS fallback. No real message is sent in this pilot.</Notice>
      <form onSubmit={submit} onChange={() => { setMatch(null); setError(""); }}>
        <Field label="Full name"><input id="new-name" name="name" required /></Field>
        <fieldset className="profile-edit-group"><legend>Account and contact details</legend><div className="two">
          <Field label="Personal email" hint="Preferred invitation address"><input id="new-personal-email" name="personalEmail" type="email" autoComplete="off" /></Field>
          <Field label="Personal phone" hint="SMS fallback"><input id="new-phone" name="phone" type="tel" /></Field>
          <Field label="Work email" hint="Optional; can be assigned later by IT"><input id="new-work-email" name="workEmail" type="email" autoComplete="off" /></Field>
          <Field label="Work phone" hint="Optional"><input id="new-work-phone" name="workPhone" type="tel" /></Field>
        </div></fieldset>
        <div className="two">
          <Field label="Contract type"><select id="new-type" name="type"><option>Casual</option><option>Contract</option><option>Permanent</option></select></Field>
          <Field label="Employment type"><select id="new-basis" name="basis"><option>Full-time</option><option>Part-time</option></select></Field>
          <Field label="Designation"><input id="new-role" name="role" placeholder="Packer" /></Field>
          <Field label="Sex" hint="Used for maternity and paternity leave"><select id="new-sex" name="sex"><option>Woman</option><option>Man</option></select></Field>
          <Field label="Department"><select id="new-department" name="department" value={department} onChange={(e) => setDepartment(e.target.value)}>{DEPARTMENTS.map((d) => <option key={d}>{d}</option>)}</select></Field>
          <Field label="Site"><select id="new-site" name="site" value={siteName} onChange={(e) => setSiteName(e.target.value)}>{SITES.map((s) => <option key={s.name}>{s.name}</option>)}</select></Field>
          <Field label="Line manager"><select id="new-manager" name="manager">{leaders.map((m) => <option key={m.id} value={m.id}>{m.name}, {m.role}</option>)}</select></Field>
          <Field label="Team"><select id="new-team" name="team">{TEAMS.map((t) => <option key={t}>{t}</option>)}</select></Field>
          <Field label="Hiring date"><input id="new-start" name="start" type="date" defaultValue={TODAY} required /></Field>
          <Field label="Basic salary a month (₦)"><input id="new-basic" name="basic" type="number" min="0" max={MAX_MAJOR} step="0.01" required /></Field>
          <Field label="Housing allowance a month (₦)"><input id="new-housing" name="housing" type="number" min="0" max={MAX_MAJOR} step="0.01" required /></Field>
          <Field label="Transport allowance a month (₦)"><input id="new-transport" name="transport" type="number" min="0" max={MAX_MAJOR} step="0.01" required /></Field>
          <Field label="Other allowance a month (₦)"><input id="new-other" name="other" type="number" min="0" max={MAX_MAJOR} step="0.01" required /></Field>
        </div>
        <Field label="Nationality"><input id="new-nationality" name="nationality" defaultValue="Nigerian" required /></Field>
        <label className="tick"><input id="new-pension-eligible" type="checkbox" name="pensionEligible" defaultChecked /> Eligible for pension</label>
        {error && <Notice tone="alert">{error}. {match && <a href={`#employee-${match.id}`} onClick={onClose}>Open {match.name}’s record{match.status === "Left" ? " to rehire" : ""}</a>}</Notice>}
        <button>Save hire and create account</button>
      </form>
    </Drawer>
  );
}

const SAMPLE = `${hireColumns.join(",")}
Sample Employee,Woman,0800 555 9001,new.employee@example.com,,Casual,Packer,Agbara plant,Team A,2026-12-29,15000,6000,3000,6000,Nigerian,yes
Sample Graduate,Man,0800 555 9002,new.graduate@example.com,graduate@kolanut.example,Contract,Store officer,Ikeja plant,Team B,2026-12-29,22500,9000,4500,9000,Ghanaian,yes
Missing Pay,Man,0800 555 9003,missing.pay@example.com,,Casual,Loader,Agbara plant,Team A,2026-12-29,,0,0,0,Nigerian,no`;

function ImportEmployees({ onClose }: { onClose: () => void }) {
  const { state, dispatch, org } = useStore();
  const toast = useToast();
  const [text, setText] = useState("");
  const read = useMemo(() => {
    const { error, rows } = hireRows(text);
    const good: Employee[] = [], bad: string[] = [];
    const firstId = nextId(state.employees);
    rows.forEach(({ f, error: rowError, nationality, pensionEligible }, i) => {
      const site = SITES.find((candidate) => candidate.name === f.site);
      const reject = (why: string) => bad.push(`Row ${i + 2}: ${why}`);
      if (rowError || !site) return reject(rowError || `Unknown site "${f.site}"`);
      const personalEmail = normaliseEmail(f.personal_email), workEmail = normaliseEmail(f.work_email);
      try {
        const salary = salaryValue(f);
        const employee: Employee = {
          ...blank(f.start_date), id: `KM-${String(firstId + good.length).padStart(5, "0")}`, name: f.name.trim(), sex: f.sex as Employee["sex"],
          department: departmentOf(f.role), managerId: managersFor(state.employees, org, site.name, departmentOf(f.role), SITE_LEADS[site.name].plant)[0]?.id,
          hrbpId: SITE_LEADS[site.name].hrbp, salary, grade: gradeFor(f.type as EmployeeType, totalSalary(salary)), phone: f.phone.trim(), type: f.type as EmployeeType,
          role: f.role.trim() || "Not set", site: site.name, team: f.team || "Team A", residenceState: site.state,
          nationality, pensionEligible, groupLifeCovered: nationality === "Nigerian" && f.type !== "Casual",
          profile: { contacts: { personal: { email: personalEmail || undefined, mobile: f.phone.trim() || undefined }, work: { email: workEmail || undefined } } },
        };
        const issue = hireError(employee, state.employees, state.users);
        if (issue) return reject(issue.message);
        good.push(employee);
      } catch (cause) {
        reject(cause instanceof Error ? cause.message : "Invalid employee details");
      }
    });
    return { error, good, bad };
  }, [text, state.employees, state.users, org]);
  return (
    <Drawer title="Import employees" onClose={onClose}>
      <p>Use one row per person with these columns: {hireColumns.join(", ")}. Salary components are monthly naira amounts. If omitted, the nationality and pension_eligible (yes/no) columns default to Nigerian and yes.</p>
      <div className="actions"><button className="quiet" onClick={async () => toast(await saveFile("employees-template.csv", SAMPLE))}>Get the template</button><button className="quiet" onClick={() => setText(SAMPLE)}>Try sample rows</button></div>
      <Field label="CSV file"><input id="import-file" type="file" accept=".csv,text/csv" onChange={async (e) => setText((await e.target.files?.[0]?.text()) ?? "")} /></Field>
      {text && (read.error ? <Notice tone="alert">{read.error}</Notice> : <>
        <p><b>{read.good.length} ready to add.</b> {read.bad.length} need fixing in the file. Each person starts under a manager in their department; change it later with a transfer.</p>
        {read.bad.length > 0 && <ul className="plain">{read.bad.slice(0, 20).map((b) => <li key={b}>{b}</li>)}</ul>}
        <button disabled={!read.good.length} onClick={() => { dispatch({ type: "addEmployees", employees: read.good }); toast(`${read.good.length} employees added`); onClose(); }}>Add {read.good.length} employees</button>
      </>)}
    </Drawer>
  );
}

const editText = (values: Record<string, string>, key: string, label: string, maxLength = 120, required = false) => {
  const value = (values[key] ?? "").trim();
  if (required && !value) throw new Error(`${label} is required`);
  if (value.length > maxLength) throw new Error(`${label} must be ${maxLength} characters or fewer`);
  return value;
};
const editEmail = (values: Record<string, string>, key: string, label: string) => {
  const value = editText(values, key, label, 254);
  if (value && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) throw new Error(`${label} must be a valid email address`);
  return value;
};
const editPhone = (values: Record<string, string>, key: string, label: string) => {
  const value = editText(values, key, label, 24);
  if (value && !/^\+?[0-9][0-9 ()-]{5,22}$/.test(value)) throw new Error(`${label} must be a valid phone number`);
  return value;
};
const editDate = (values: Record<string, string>, key: string, label: string) => {
  const value = editText(values, key, label, 10);
  if (value && (!isDate(value) || value < "1900-01-01" || value > "2100-12-31")) throw new Error(`${label} must be a valid date between 1900 and 2100`);
  return value;
};
const editNumber = (values: Record<string, string>, key: string, label: string, min: number, max: number, integer = false) => {
  const raw = (values[key] ?? "").trim();
  if (!raw) return undefined;
  const value = Number(raw);
  if (!Number.isFinite(value) || value < min || value > max || (integer && !Number.isInteger(value))) throw new Error(`${label} must be ${integer ? "a whole number" : "a number"} from ${min} to ${max}`);
  return value;
};

function EditText({ label, name, value = "", type = "text", required = false, maxLength = 120, autoComplete }: { label: string; name: string; value?: string; type?: "text" | "email" | "tel" | "date"; required?: boolean; maxLength?: number; autoComplete?: string }) {
  return <Field label={label}><input id={`e-${name}`} name={name} type={type} defaultValue={value} required={required} maxLength={type === "date" ? undefined : maxLength} autoComplete={autoComplete} /></Field>;
}
function EditNumber({ label, name, value, min, max, step = "any" }: { label: string; name: string; value?: number; min: number; max: number; step?: string }) {
  return <Field label={label}><input id={`e-${name}`} name={name} type="number" defaultValue={value} min={min} max={max} step={step} /></Field>;
}

function ProfileEditor({ employee: w, onClose }: { employee: Employee; onClose: () => void }) {
  const { state, dispatch } = useStore();
  const toast = useToast();
  const [error, setError] = useState("");
  const profile = w.profile;
  const save = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const f = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>;
    try {
      const yearlyRent = moneyValue(f.rent, "Yearly rent");
      const firstName = editText(f, "firstName", "First name", 80, true);
      const middleName = editText(f, "middleName", "Middle name", 80);
      const lastName = editText(f, "lastName", "Last name", 80, true);
      const fullName = editText(f, "fullName", "Full name", 200, true);
      const personalMobile = editPhone(f, "personalMobile", "Personal mobile");
      const spouseFirstName = editText(f, "spouseFirstName", "Spouse first name", 80);
      const spouseLastName = editText(f, "spouseLastName", "Spouse last name", 80);
      const spouseGender = editText(f, "spouseGender", "Spouse gender", 40);
      const spouseBirthDate = editDate(f, "spouseBirthDate", "Spouse date of birth");
      const nextProfile: ProfileMetadata = {
        name: {
          prefix: editText(f, "prefix", "Prefix", 20), firstName, middleName, lastName, fullName,
          displayName: editText(f, "displayName", "Display name", 120, true),
        },
        personal: {
          pronouns: editText(f, "pronouns", "Pronouns", 60),
          disabilityStatus: editText(f, "disabilityStatus", "Disability status", 120),
          veteranStatus: editText(f, "veteranStatus", "Veteran status", 80),
        },
        contacts: {
          work: {
            email: editEmail(f, "workEmail", "Work email"), mobile: editPhone(f, "workMobile", "Work mobile"),
            phone: editPhone(f, "workPhone", "Work phone"), skype: editText(f, "skype", "Skype", 120),
          },
          personal: {
            email: editEmail(f, "personalEmail", "Personal email"), mobile: personalMobile,
            phone: editPhone(f, "personalPhone", "Personal phone"), skype: editText(f, "personalSkype", "Personal Skype", 120),
          },
        },
        identification: {
          nationalId: editText(f, "nationalId", "National ID", 64), passport: editText(f, "passport", "Passport", 64),
          socialSecurity: editText(f, "socialSecurity", "Social security", 64),
        },
        family: {
          maritalStatus: editText(f, "maritalStatus", "Marital status", 40),
          dependants: editNumber(f, "dependants", "Dependants", 0, 50, true),
          spouse: spouseFirstName || spouseLastName || spouseGender || spouseBirthDate ? { firstName: spouseFirstName, lastName: spouseLastName, gender: spouseGender, birthDate: spouseBirthDate } : undefined,
        },
        financial: {
          accountName: editText(f, "accountName", "Account name", 160),
          accountType: editText(f, "accountType", "Account type", 60),
          accountCategory: editText(f, "accountCategory", "Account category", 100),
        },
        employment: {
          employmentContract: editText(f, "employmentContract", "Employment contract", 160),
          salaryPayType: editText(f, "salaryPayType", "Salary pay type", 60),
          calendar: editText(f, "calendar", "Calendar", 100),
          ftePercent: editNumber(f, "ftePercent", "FTE%", 0, 100),
          weeklyHours: editNumber(f, "weeklyHours", "Weekly hours", 0, 168),
          fullTimeWorkingPattern: editText(f, "fullTimeWorkingPattern", "Full-time working pattern", 200),
          personalWorkingPattern: editText(f, "personalWorkingPattern", "Personal working pattern", 200),
          actualWorkingPattern: editText(f, "actualWorkingPattern", "Actual working pattern", 200),
          nonWorkingDayHours: editNumber(f, "nonWorkingDayHours", "Hours in days not worked", 0, 24),
          reason: editText(f, "employmentReason", "Reason", 240),
          changedBy: state.user.name,
          contractEndDate: editDate(f, "contractEndDate", "Contract end"),
        },
      };
      const birthDate = editDate(f, "birth", "Date of birth");
      const permitExpiry = editDate(f, "permit", "Work permit end date");
      dispatch({ type: "editEmployee", id: w.id, what: "profile details updated", change: {
        name: fullName, phone: personalMobile, sex: f.sex as Employee["sex"], basis: f.basis as Employee["basis"],
        nextOfKin: { name: editText(f, "kin", "Emergency contact", 160), phone: editPhone(f, "kinphone", "Emergency mobile") },
        townOfOrigin: editText(f, "town", "Town of origin", 120), birthDate,
        bank: f.bank || undefined, account: editText(f, "account", "Bank reference", 64) || undefined,
        pensionAdmin: f.admin || undefined, pensionPin: editText(f, "pin", "Pension number", 64) || undefined,
        taxId: editText(f, "taxId", "Tax ID", 64) || undefined, pensionEligible: Boolean(f.pensionEligible), groupLifeCovered: Boolean(f.groupLifeCovered),
        rent: { yearlyRent, landlord: editText(f, "landlord", "Landlord", 160), landlordTaxId: editText(f, "landlordTaxId", "Landlord's Tax ID", 64), propertyAddress: editText(f, "propertyAddress", "Rental property address", 240), proof: Boolean(f.proof) },
        nhfConsent: Boolean(f.nhf), writtenTerms: Boolean(f.terms), documents: { ...w.documents, "Employment letter": Boolean(f.terms) },
        residenceState: editText(f, "state", "State of residence", 80, true), nationality: editText(f, "nationality", "Nationality", 80, true),
        taxResident: Boolean(f.resident), permitExpiry: permitExpiry || undefined, profile: nextProfile,
      } });
      setError("");
      onClose();
      toast("Changes saved");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Enter valid profile details"); }
  };
  const names = profile?.name, contacts = profile?.contacts, family = profile?.family, employment = profile?.employment;
  return <Drawer title={`Edit ${w.name}`} onClose={onClose}><form className="profile-edit-form" onSubmit={save}>
    {error && <Notice tone="alert">{error}</Notice>}
    <fieldset className="profile-edit-group"><legend>Names and personal details</legend><div className="two">
      <EditText label="Prefix" name="prefix" value={names?.prefix} maxLength={20} /><EditText label="First name" name="firstName" value={names?.firstName} required maxLength={80} />
      <EditText label="Middle name" name="middleName" value={names?.middleName} maxLength={80} /><EditText label="Last name" name="lastName" value={names?.lastName} required maxLength={80} />
      <EditText label="Full name" name="fullName" value={names?.fullName ?? w.name} required maxLength={200} /><EditText label="Display name" name="displayName" value={names?.displayName ?? w.name} required maxLength={120} />
      <EditText label="Pronouns" name="pronouns" value={profile?.personal?.pronouns} maxLength={60} /><EditText label="Disability status" name="disabilityStatus" value={profile?.personal?.disabilityStatus} />
      <EditText label="Veteran status" name="veteranStatus" value={profile?.personal?.veteranStatus} maxLength={80} /><EditText label="Date of birth" name="birth" value={w.birthDate} type="date" />
      <Field label="Sex"><select id="e-sex" name="sex" defaultValue={w.sex}><option>Woman</option><option>Man</option></select></Field>
      <EditText label="Nationality" name="nationality" value={w.nationality} required maxLength={80} /><EditText label="Town of origin" name="town" value={w.townOfOrigin} />
      <EditText label="State of residence" name="state" value={w.residenceState} required maxLength={80} /><EditText label="Work permit ends" name="permit" value={w.permitExpiry} type="date" />
    </div></fieldset>
    <fieldset className="profile-edit-group"><legend>Contact details</legend><div className="two">
      <EditText label="Work email" name="workEmail" value={contacts?.work?.email} type="email" maxLength={254} /><EditText label="Personal email" name="personalEmail" value={contacts?.personal?.email} type="email" maxLength={254} />
      <EditText label="Work mobile" name="workMobile" value={contacts?.work?.mobile} type="tel" maxLength={24} /><EditText label="Personal mobile" name="personalMobile" value={contacts?.personal?.mobile ?? w.phone} type="tel" maxLength={24} />
      <EditText label="Work phone" name="workPhone" value={contacts?.work?.phone} type="tel" maxLength={24} /><EditText label="Personal phone" name="personalPhone" value={contacts?.personal?.phone} type="tel" maxLength={24} />
      <EditText label="Work Skype" name="skype" value={contacts?.work?.skype} /><EditText label="Personal Skype" name="personalSkype" value={contacts?.personal?.skype} />
      <EditText label="Emergency contact" name="kin" value={w.nextOfKin.name} maxLength={160} /><EditText label="Emergency mobile" name="kinphone" value={w.nextOfKin.phone} type="tel" maxLength={24} />
    </div></fieldset>
    <fieldset className="profile-edit-group"><legend>Identification and family</legend><div className="two">
      <EditText label="National ID" name="nationalId" value={profile?.identification?.nationalId} maxLength={64} autoComplete="off" /><EditText label="Passport" name="passport" value={profile?.identification?.passport} maxLength={64} autoComplete="off" />
      <EditText label="Social security" name="socialSecurity" value={profile?.identification?.socialSecurity} maxLength={64} autoComplete="off" /><EditText label="Tax ID" name="taxId" value={w.taxId} maxLength={64} autoComplete="off" />
      <EditText label="Marital status" name="maritalStatus" value={family?.maritalStatus} maxLength={40} /><EditNumber label="Dependants" name="dependants" value={family?.dependants} min={0} max={50} step="1" />
      <EditText label="Spouse first name" name="spouseFirstName" value={family?.spouse?.firstName} maxLength={80} /><EditText label="Spouse last name" name="spouseLastName" value={family?.spouse?.lastName} maxLength={80} />
      <EditText label="Spouse gender" name="spouseGender" value={family?.spouse?.gender} maxLength={40} /><EditText label="Spouse date of birth" name="spouseBirthDate" value={family?.spouse?.birthDate} type="date" />
    </div></fieldset>
    <fieldset className="profile-edit-group"><legend>Employment and working pattern</legend><div className="two">
      <Field label="Employment type"><select id="e-basis" name="basis" defaultValue={w.basis}><option>Full-time</option><option>Part-time</option></select></Field>
      <EditText label="Employment contract" name="employmentContract" value={employment?.employmentContract} maxLength={160} />
      <EditText label="Salary pay type" name="salaryPayType" value={employment?.salaryPayType} maxLength={60} /><EditText label="Calendar" name="calendar" value={employment?.calendar} maxLength={100} />
      <EditNumber label="FTE%" name="ftePercent" value={employment?.ftePercent} min={0} max={100} step="0.01" /><EditNumber label="Weekly hours" name="weeklyHours" value={employment?.weeklyHours} min={0} max={168} step="0.25" />
      <EditText label="Full-time working pattern" name="fullTimeWorkingPattern" value={employment?.fullTimeWorkingPattern} maxLength={200} /><EditText label="Personal working pattern" name="personalWorkingPattern" value={employment?.personalWorkingPattern} maxLength={200} />
      <EditText label="Actual working pattern" name="actualWorkingPattern" value={employment?.actualWorkingPattern} maxLength={200} /><EditNumber label="Hours in days not worked" name="nonWorkingDayHours" value={employment?.nonWorkingDayHours} min={0} max={24} step="0.25" />
      <EditText label="Reason" name="employmentReason" value={employment?.reason} maxLength={240} /><EditText label="Contract end" name="contractEndDate" value={employment?.contractEndDate} type="date" />
      <Field label="Changed by"><input id="e-changed-by" value={state.user.name} readOnly /></Field>
    </div></fieldset>
    <fieldset className="profile-edit-group"><legend>Financial, pension and tax</legend><div className="two">
      <EditText label="Account name" name="accountName" value={profile?.financial?.accountName} maxLength={160} /><EditText label="Account type" name="accountType" value={profile?.financial?.accountType} maxLength={60} />
      <EditText label="Account category" name="accountCategory" value={profile?.financial?.accountCategory} maxLength={100} />
      <Field label="Bank"><select id="e-bank" name="bank" defaultValue={w.bank ?? ""}><option value="">Not set</option>{BANKS.map((bank) => <option key={bank}>{bank}</option>)}</select></Field>
      <EditText label="Bank reference" name="account" value={w.account} maxLength={64} autoComplete="off" />
      <Field label="Pension administrator"><select id="e-admin" name="admin" defaultValue={w.pensionAdmin ?? ""}><option value="">Not set</option>{PENSION_ADMINS.map((admin) => <option key={admin}>{admin}</option>)}</select></Field>
      <EditText label="Pension number" name="pin" value={w.pensionPin} maxLength={64} autoComplete="off" />
      <Field label="Yearly rent (₦)"><input id="e-rent" name="rent" type="number" min="0" max={MAX_MAJOR} step="0.01" defaultValue={toMajor(w.rent.yearlyRent)} required /></Field>
      <EditText label="Landlord" name="landlord" value={w.rent.landlord} maxLength={160} /><EditText label="Landlord's Tax ID" name="landlordTaxId" value={w.rent.landlordTaxId} maxLength={64} autoComplete="off" />
      <EditText label="Rental property address" name="propertyAddress" value={w.rent.propertyAddress} maxLength={240} />
    </div><p>{w.bankVerifiedAt ? `Bank details verified ${showDate(w.bankVerifiedAt)}; any bank change will need verification again.` : "Bank changes must be verified."}</p></fieldset>
    <fieldset className="profile-edit-group"><legend>Payroll settings and declarations</legend>
      <label className="tick"><input id="e-pension-eligible" type="checkbox" name="pensionEligible" defaultChecked={w.pensionEligible} /> Eligible for pension</label>
      <label className="tick"><input id="e-group-life" type="checkbox" name="groupLifeCovered" defaultChecked={w.groupLifeCovered} /> Covered by group life insurance</label>
      <label className="tick"><input id="e-proof" type="checkbox" name="proof" defaultChecked={w.rent.proof} /> Proof of rent received</label>
      <label className="tick"><input id="e-nhf" type="checkbox" name="nhf" defaultChecked={w.nhfConsent} /> Agreed to join the housing fund</label>
      <label className="tick"><input id="e-terms" type="checkbox" name="terms" defaultChecked={w.writtenTerms} /> Written terms given</label>
      <label className="tick"><input id="e-resident" type="checkbox" name="resident" defaultChecked={w.taxResident} /> Tax resident in Nigeria</label>
    </fieldset>
    <button>Save changes</button>
  </form></Drawer>;
}

export function EmployeeProfile({ id }: { id: string }) {
  const { state, dispatch, employeeById, company } = useStore();
  const toast = useToast();
  const visible = useVisibleEmployees();
  const [section, setSection] = useState<ProfileSection>("Overview");
  const [open, setOpen] = useState<"edit" | "pay" | "leave" | "transfer" | "letter" | "exit" | null>(null);
  const w = employeeById.get(id);
  const own = state.user.employeeId === id;
  if (!w || (!own && !visible.some((employee) => employee.id === id))) return <Page title="No access to this record" intro="The ID may be wrong, or this person isn't in your part of the company."><a href={own ? "#me" : "#employees"}>Back</a></Page>;
  const edit = may(state, "Add and edit employees");
  const privateDetails = own || canSeePrivate(state);
  const active = w.status === "Active";
  const review = state.reviews.find((candidate) => candidate.employeeId === id);
  const privateSections: ProfileSection[] = ["Personal", "Personal contact details", "Identification", "Family Details", "Financial", "Documents"];
  const shown = PROFILE_SECTIONS.filter((item) => (item !== "Payroll" || canSeePay(state, id)) && (item !== "Performance" || (w.type !== "Casual" && state.settings.modules.performance)) && (!privateSections.includes(item) || privateDetails));
  const groups = PROFILE_GROUPS.map(([group, items]): [string, ProfileSection[]] => [group, items.filter((item) => shown.includes(item))]).filter(([, items]) => items.length);
  const requests = new Set(state.approvals.filter((approval) => employeeOf(approval) === id).map((approval) => approval.id));
  const changes = state.audit.filter((entry) => entry.entityId === id || (entry.entityId !== undefined && requests.has(entry.entityId))).slice(0, 12);
  const verifyBank = edit && w.bank && w.account && !w.bankVerifiedAt && <button className="quiet" onClick={() => { dispatch({ type: "verifyBank", id }); toast("Bank details verified"); }}>Verify bank details</button>;
  return <Page title={displayName(w)} intro={<>{w.id}, {w.role}, {w.department}{!active && `. Left ${showDate(w.exitDate)}`}. {w.nextExit && <><Badge tone="wait">Leaves {showDate(w.nextExit.date)}</Badge> </>}{active && company.isAway(w.id) && <><Badge tone="wait">{state.absentToday.includes(w.id) ? "Absent today" : "On leave today"}</Badge> </>}<a href={own ? "#me" : "#employees"}>{own ? "My page" : "All employees"}</a> <a href={`#chart-${w.id}`}>Show in org chart</a></>}
    actions={active ? <><SeeAs id={w.id} />{verifyBank}{edit && <button onClick={() => setOpen("edit")}>Edit details</button>}
      {["Mark people absent", "Propose transfers", "Propose pay changes", "Issue letters", "Add and edit employees"].some((permission) => may(state, permission as Permission)) && <details className="more-menu" onClick={(event) => { if ((event.target as Element).closest("div button")) event.currentTarget.open = false; }}><summary className="button quiet">More actions</summary><div>
        {may(state, "Propose transfers") && <button onClick={() => setOpen("transfer")}>Transfer</button>}
        {may(state, "Propose pay changes") && <button onClick={() => setOpen("pay")}>Change salary</button>}
        {may(state, "Issue letters") && <button onClick={() => setOpen("letter")}>Write a letter</button>}
        {may(state, "Mark people absent") && !(company.isAway(w.id) && !state.absentToday.includes(w.id)) && <button onClick={() => { const absent = !state.absentToday.includes(w.id); dispatch({ type: "setAbsent", id: w.id, absent }); toast(absent ? "Marked absent. New requests go to the next manager up." : "Marked present"); }}>{state.absentToday.includes(w.id) ? "Mark present" : "Mark absent today"}</button>}
        {(edit || w.managerId === state.user.employeeId) && !own && !w.nextExit && <button className="danger" onClick={() => setOpen("exit")}>Record exit</button>}
      </div></details>}</>
      : edit && <><ConfirmButton question={`Start a new employment period for ${w.name} today?`} yes="Rehire" onConfirm={() => { dispatch({ type: "rehire", id }); toast(`${w.name} rehired from today. Restore the account in Settings, under Users.`); }}>Rehire from today</ConfirmButton>{verifyBank}</>}>
    <div className="profile-mobile-nav"><Field label="Section of the record"><select id="profile-section" value={section} onChange={(event) => setSection(event.target.value as ProfileSection)}>{groups.map(([group, items]) => <optgroup key={group} label={group}>{items.map((item) => <option key={item} value={item}>{SECTION_NAMES[item] ?? item}</option>)}</optgroup>)}</select></Field></div>
    <div className="profile-layout">
      <nav className="profile-sidebar" aria-label="Employee profile sections">{groups.map(([group, items]) => <Fragment key={group}><h2>{group}</h2>{items.map((item) => <button key={item} aria-current={section === item ? "page" : undefined} onClick={() => setSection(item)}>{SECTION_NAMES[item] ?? item}</button>)}</Fragment>)}</nav>
      <div className="profile-content" tabIndex={-1}>
        {section !== "Leave" && section !== "Letters" && section !== "Performance" && section !== "Documents" && section !== "History" && <ProfileSectionView employee={w} section={section} />}
        {section === "Leave" && <>{active && may(state, "Request leave for an employee") && <div className="actions"><button onClick={() => setOpen("leave")}>Request leave</button></div>}<LeaveCards employee={w} /><section><h2>Leave history</h2><LeaveHistory employee={w} /></section></>}
        {section === "Letters" && <Letters employee={w} own={own} />}
        {section === "Performance" && <section><h2>2026 review</h2>{review ? <><p>{review.stage === "Done" ? `Finished: ${review.rating}, ${RATINGS[review.rating!].toLowerCase()}` : `Stage: ${review.stage.toLowerCase()}`}. <a href="#performance">Open yearly performance</a></p><ul className="plain">{review.goals.map((goal) => <li key={goal.text}>{goal.text}<small>{goal.weight}% of the rating{goal.score ? `, scored ${goal.score} of 5` : ""}</small></li>)}</ul></> : <p>Not part of the 2026 review, because they joined after June.</p>}</section>}
        {section === "Documents" && <section><h2>Documents received</h2><ul className="plain">{DOCUMENTS.map((document) => <li key={document}><label className="tick"><input id={`doc-${document.toLowerCase().replace(/ /g, "-")}`} type="checkbox" disabled={!edit} checked={w.documents[document]} onChange={(event) => dispatch({ type: "editEmployee", id, what: `${document.toLowerCase()} ${event.target.checked ? "received" : "marked missing"}`, change: { documents: { ...w.documents, [document]: event.target.checked }, ...(document === "Employment letter" ? { writtenTerms: event.target.checked } : {}) } })} /> {document}</label></li>)}</ul><p>This prototype records what was received. The finished app will store the files.</p></section>}
        {section === "History" && <div className="split"><section><h2>Career history</h2><Timeline employee={w} own={own} /></section>{privateDetails && <section><h2>Changes to this record</h2><ul className="plain">{changes.map((entry) => <li key={entry.id}>{entry.what}<small>{entry.who}, {showDate(entry.at.slice(0, 10))}</small></li>)}{!changes.length && <li>No changes in this session.</li>}</ul></section>}</div>}
      </div>
    </div>
    {open === "pay" && <PayChangeForm employee={w} onClose={() => setOpen(null)} />}
    {open === "leave" && <LeaveForm employee={w} onClose={() => setOpen(null)} />}
    {open === "transfer" && <TransferForm employee={w} onClose={() => setOpen(null)} />}
    {open === "letter" && <IssueLetter employee={w} onClose={() => setOpen(null)} />}
    {open === "exit" && <ExitForm employee={w} onClose={() => setOpen(null)} />}
    {open === "edit" && <ProfileEditor employee={w} onClose={() => setOpen(null)} />}
  </Page>;
}
