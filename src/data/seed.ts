import { addDays } from "./dates";
import type { LeaveUse } from "../leave/policy";
import { countDays } from "../leave/policy";
import type { Review } from "../performance/score";
import { rate } from "../performance/score";
import { COMPETENCIES, createDefaultAssessment, type Rating } from "../performance/assessment";
import { ngn, rateOf } from "../payroll/money";
import { DOCUMENTS, salaryFromTotal, totalSalary, type DocumentName, type Extra, type Grade, type LeaveRequest, type Employee, type SalaryHistoryEntry, type WorkHistoryEntry } from "./types";
import { emptyInput, type PayrollInputRow } from "../payroll/inputs";

/** Repeatable random numbers: everyone who opens the prototype sees the same factory. */
function random(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const COMPANY = "Kolanut Mills Ltd";
export const SITES = [
  { name: "Agbara plant", state: "Ogun", share: 0.55 },
  { name: "Ikeja plant", state: "Lagos", share: 0.3 },
  { name: "Kano plant", state: "Kano", share: 0.15 },
];
export const TEAMS = ["Team A", "Team B", "Team C"];
export const BANKS = ["Harbour Bank", "Crestline Bank", "Palmgate Bank", "Northfield Bank"];
export const PENSION_ADMINS = ["Baobab Pensions", "Cedar Pensions", "Unity Oak Pensions"];

const DEPARTMENT_OF: Record<string, string> = { Packer: "Packaging", Sorter: "Packaging", Loader: "Warehouse", Storekeeper: "Warehouse", "Store officer": "Warehouse", Cleaner: "Facilities", "Quality assistant": "Quality", Electrician: "Maintenance", "Line technician": "Maintenance", "Machine technician": "Maintenance", "Admin officer": "HR and admin", Accountant: "Finance", "Finance manager": "Finance" };
export const departmentOf = (role: string) => DEPARTMENT_OF[role] ?? "Production";
export const DEPARTMENTS = ["Production", "Packaging", "Warehouse", "Maintenance", "Quality", "Facilities", "HR and admin", "Finance", "Management"];
export const GRADES: Grade[] = [
  { name: "1 Casual", min: ngn(30_000), max: ngn(40_000) },
  { name: "2 Assistant", min: ngn(40_000), max: ngn(75_000) },
  { name: "3 Skilled", min: ngn(75_000), max: ngn(150_000) },
  { name: "4 Senior", min: ngn(150_000), max: ngn(300_000) },
  { name: "5 Manager", min: ngn(300_000), max: ngn(1_500_000) },
];
export const gradeFor = (type: Employee["type"], pay: number) => (type === "Casual" ? GRADES[0] : GRADES.slice(1).find((g) => pay < g.max) ?? GRADES[4]).name;
const WOMEN = new Set("Amina Ngozi Folake Blessing Zainab Halima Chioma Fatima Grace Adaeze Hauwa Ronke Esther Yetunde Peace Maryam Joy Titi Rita".split(" "));
const TOWNS = ["Abeokuta", "Ibadan", "Enugu", "Onitsha", "Kano", "Zaria", "Benin City", "Uyo"];

const FIRST = "Amina Chinedu Tunde Ngozi Musa Folake Ibrahim Blessing Emeka Zainab Segun Halima Uche Bola Yakubu Chioma Kunle Fatima Obinna Grace Sani Adaeze Femi Hauwa Ifeanyi Ronke Abdullahi Esther Kelechi Yetunde Umar Peace Dayo Maryam Nnamdi Joy Ismaila Titi Okon Rita".split(" ");
const LAST = "Okafor Adeyemi Bello Eze Balogun Musa Nwosu Ogunleye Abubakar Obi Lawal Danjuma Okonkwo Afolabi Garba Umeh Salami Yusuf Etim Ojo Idris Nwachukwu Akinola Suleiman Bassey Olawale Aliyu Onyeka Shehu Adebayo".split(" ");
const CASUAL_ROLES = ["Packer", "Loader", "Machine helper", "Cleaner", "Sorter"];
const GRADUATE_ROLES = ["Quality assistant", "Store officer", "Line technician", "Admin officer"];
const STAFF_ROLES = ["Machine operator", "Electrician", "Storekeeper", "Accountant"];
const MANAGER_ROLES = ["Production manager", "Shift manager", "Finance manager"];

/** People the demo signs in as, and the managers above them. */
export const IDS = { employee: "KM-00002", ceo: "KM-00003", finance: "KM-00005", hr: "KM-00006", hrbp: "KM-00007", plant: "KM-00008", supervisor: "KM-00009", casual: "KM-00010" };
const [AGBARA, IKEJA, KANO] = SITES.map((s) => s.name);
const NAMED: Record<string, { name: string; role: string; department: string; site: string; salary: Employee["salary"]; startDate: string; type?: "Casual" }> = {
  [IDS.employee]: { name: "Peace Nwosu", role: "Machine operator", department: "Production", site: AGBARA, salary: salaryFromTotal(ngn(125_000)), startDate: "2023-03-06" },
  [IDS.ceo]: { name: "Halima Garba", role: "Chief executive officer", department: "Management", site: IKEJA, salary: salaryFromTotal(ngn(1_500_000)), startDate: "2016-02-01" },
  [IDS.finance]: { name: "Ifeanyi Obi", role: "Finance head", department: "Finance", site: IKEJA, salary: salaryFromTotal(ngn(1_100_000)), startDate: "2018-07-02" },
  [IDS.hr]: { name: "Ronke Adebayo", role: "HR manager", department: "HR and admin", site: IKEJA, salary: salaryFromTotal(ngn(900_000)), startDate: "2019-04-01" },
  [IDS.hrbp]: { name: "Sani Aliyu", role: "HR business partner", department: "HR and admin", site: AGBARA, salary: salaryFromTotal(ngn(420_000)), startDate: "2021-01-11" },
  [IDS.plant]: { name: "Bola Eze", role: "Plant manager", department: "Production", site: AGBARA, salary: salaryFromTotal(ngn(1_000_000)), startDate: "2017-09-04" },
  [IDS.supervisor]: { name: "Segun Ojo", role: "Production supervisor", department: "Production", site: AGBARA, salary: salaryFromTotal(ngn(180_000)), startDate: "2020-05-18" },
  [IDS.casual]: { name: "Musa Bello", role: "Machine helper", department: "Production", site: AGBARA, salary: salaryFromTotal(ngn(32_000)), startDate: "2025-09-01", type: "Casual" },
  "KM-00011": { name: "Adaeze Umeh", role: "Plant manager", department: "Production", site: IKEJA, salary: salaryFromTotal(ngn(950_000)), startDate: "2018-03-05" },
  "KM-00012": { name: "Umar Shehu", role: "Plant manager", department: "Production", site: KANO, salary: salaryFromTotal(ngn(900_000)), startDate: "2019-10-07" },
  "KM-00013": { name: "Grace Bassey", role: "HR business partner", department: "HR and admin", site: IKEJA, salary: salaryFromTotal(ngn(400_000)), startDate: "2022-02-14" },
  "KM-00014": { name: "Ibrahim Musa", role: "HR business partner", department: "HR and admin", site: KANO, salary: salaryFromTotal(ngn(380_000)), startDate: "2022-08-01" },
};
const NAMED_MANAGERS: Record<string, string> = { [IDS.employee]: IDS.supervisor, [IDS.casual]: IDS.supervisor, [IDS.supervisor]: IDS.plant, [IDS.plant]: IDS.ceo, [IDS.finance]: IDS.ceo, [IDS.hr]: IDS.ceo, [IDS.hrbp]: IDS.hr, "KM-00011": IDS.ceo, "KM-00012": IDS.ceo, "KM-00013": IDS.hr, "KM-00014": IDS.hr };
export const SITE_LEADS: Record<string, { plant: string; hrbp: string }> = { [AGBARA]: { plant: IDS.plant, hrbp: IDS.hrbp }, [IKEJA]: { plant: "KM-00011", hrbp: "KM-00013" }, [KANO]: { plant: "KM-00012", hrbp: "KM-00014" } };

type BaseEmployee = Omit<Employee, "basis" | "managerId" | "hrbpId" | "sex" | "birthDate" | "townOfOrigin" | "department" | "grade" | "nextOfKin" | "documents">;

export function makeEmployees(count = 5200): Employee[] {
  const rnd = random(2612);
  const pick = <T,>(list: T[]) => list[Math.floor(rnd() * list.length)];
  const between = (lo: number, hi: number, step: number) => Math.round((lo + rnd() * (hi - lo)) / step) * step;

  const more = random(414);
  const list = Array.from({ length: count }, (_, i): BaseEmployee => {
    const place = rnd();
    const site = place < 0.55 ? SITES[0] : place < 0.85 ? SITES[1] : SITES[2];
    const level = rnd();
    const foreign = i % 430 === 17;
    const casual = !foreign && level < 0.78;
    const graduate = !foreign && level >= 0.78 && level < 0.89;
    const manager = !foreign && level >= 0.99;
    const recent = rnd() < (casual ? 0.05 : 0.01);
    const startDate = recent ? addDays("2026-12-01", Math.floor(rnd() * 24)) : addDays("2026-11-28", -Math.floor(rnd() * (casual ? 420 : 2400)));
    const left = casual && rnd() < 0.014;
    const pay = foreign ? between(600_000, 1_200_000, 50_000) : casual ? between(30_000, 38_000, 1_000) : graduate ? between(40_000, 68_000, 1_000) : manager ? between(300_000, 1_500_000, 50_000) : between(75_000, 250_000, 5_000);
    const exitDate = left ? addDays(startDate > "2026-12-01" ? startDate : "2026-12-01", 2 + Math.floor(rnd() * 5)) : undefined;
    const [foreignName, foreignNation] = pick([["Rajesh Kumar", "Indian"], ["Li Wei", "Chinese"], ["Anand Patel", "Indian"], ["Zhang Min", "Chinese"], ["Kwame Mensah", "Ghanaian"]]);
    const hasPin = rnd() < (casual ? 0.62 : 0.97) && !foreign;
    const hasBank = rnd() < 0.992;
    return {
      id: `KM-${String(i + 1).padStart(5, "0")}`,
      companyId: "kolanut-mills",
      name: foreign ? foreignName : `${pick(FIRST)} ${pick(LAST)}`,
      phone: `0800 555 ${String(i % 10000).padStart(4, "0")}`,
      type: casual ? "Casual" : graduate ? "Contract" : "Permanent",
      role: foreign ? "Machine technician" : casual ? pick(CASUAL_ROLES) : graduate ? pick(GRADUATE_ROLES) : manager ? pick(MANAGER_ROLES) : pick(STAFF_ROLES),
      site: site.name,
      team: TEAMS[i % 3],
      salary: salaryFromTotal(ngn(pay)),
      previousSalary: !recent && !left && i % 700 === 40 ? salaryFromTotal(ngn(pay - (casual ? 2_000 : 10_000))) : undefined,
      startDate,
      serviceDate: startDate,
      employmentHistory: [],
      exitDate,
      exit: left ? { reason: "Resignation", noticePay: 0, accruedLeavePay: 0, terminationCompensation: 0, outstandingAdvance: 0, notes: "Sample resignation" } : undefined,
      status: left ? "Left" : "Active",
      payOnHold: left,
      nationality: foreign ? foreignNation : "Nigerian",
      taxResident: foreign ? i % 860 === 17 : true,
      taxId: foreign ? undefined : `SAMPLE-TAX-${100000 + i}`,
      residenceState: site.state === "Ogun" && rnd() < 0.35 ? "Lagos" : site.state,
      permitExpiry: foreign ? addDays("2027-01-20", Math.floor(rnd() * 400)) : undefined,
      writtenTerms: rnd() < (casual ? 0.7 : 0.98),
      pensionEligible: !foreign,
      pensionPin: hasPin ? `SAMPLE-${100000 + i}` : undefined,
      pensionAdmin: hasPin ? pick(PENSION_ADMINS) : undefined,
      groupLifeCovered: !foreign && !casual,
      bank: hasBank ? pick(BANKS) : undefined,
      account: hasBank ? `${i === 911 ? "SMP-000404" : `SMP-${String(i).padStart(6, "0")}`}` : undefined,
      bankVerifiedAt: hasBank ? "2026-12-15" : undefined,
      bankVerifiedBy: hasBank ? IDS.finance : undefined,
      rent: (() => {
        const amount = casual || foreign || rnd() < 0.6 ? 0 : between(200_000, manager ? 4_000_000 : 900_000, 50_000);
        const proof = rnd() < 0.8;
        return { yearlyRent: ngn(amount), landlord: amount ? "Sample landlord" : "", landlordTaxId: amount ? "SAMPLE-LANDLORD-TAX" : "", propertyAddress: amount ? `${site.name} staff accommodation` : "", proof };
      })(),
      nhfConsent: !casual && !foreign && rnd() < 0.05,
    };
  }).map((w) => (w.id === "KM-00405" ? { ...w, bank: "Harbour Bank", account: "SMP-000404" } : w.id === "KM-00912" ? { ...w, bank: "Harbour Bank" } : w));
  const people = list.map((base, i): Employee => {
    const fixed = NAMED[base.id];
    const w: BaseEmployee = fixed ? { ...base, type: "Permanent", previousSalary: undefined, serviceDate: fixed.startDate, exitDate: undefined, exit: undefined, status: "Active", payOnHold: false, nationality: "Nigerian", taxResident: true, taxId: `SAMPLE-TAX-${100000 + i}`, permitExpiry: undefined, writtenTerms: true, pensionEligible: true, pensionAdmin: PENSION_ADMINS[0], pensionPin: `SAMPLE-${100000 + i}`, groupLifeCovered: fixed.type !== "Casual", bank: BANKS[0], account: `SMP-${String(i).padStart(6, "0")}`, bankVerifiedAt: "2026-12-15", bankVerifiedBy: IDS.finance, residenceState: SITES.find((s) => s.name === fixed.site)!.state, ...fixed } : base;
    const first = w.name.split(" ")[0];
    const complete = more() < (fixed ? 1 : w.type === "Casual" ? 0.55 : 0.92);
    return {
      ...w,
      sex: WOMEN.has(first) ? "Woman" : "Man",
      birthDate: addDays("1970-01-01", 1500 + Math.floor(more() * 11_500)),
      townOfOrigin: w.nationality === "Nigerian" ? TOWNS[Math.floor(more() * TOWNS.length)] : "Outside Nigeria",
      basis: w.type !== "Casual" && !fixed && i % 97 === 5 ? "Part-time" : "Full-time",
      department: fixed?.department ?? departmentOf(w.role),
      grade: gradeFor(w.type, totalSalary(w.salary)),
      nextOfKin: complete ? { name: `${FIRST[Math.floor(more() * FIRST.length)]} ${w.name.split(" ").at(-1)}`, phone: `0800 555 ${String((i * 7) % 10000).padStart(4, "0")}` } : { name: "", phone: "" },
      documents: Object.fromEntries(DOCUMENTS.map((d) => [d, d === "Employment letter" ? w.writtenTerms : complete || more() < 0.4])) as Record<DocumentName, boolean>,
    };
  });
  return addProfiles(assignManagers(people));
}

function addProfiles(people: Employee[]): Employee[] {
  return people.map((employee, i) => {
    const parts = employee.name.split(" ");
    const firstName = parts[0];
    const lastName = parts.at(-1) ?? "";
    const middleName = FIRST[(i * 7 + 3) % FIRST.length];
    const married = i % 3 === 0;
    const fullTime = employee.basis === "Full-time";
    const work = {
      effectiveDate: employee.startDate,
      jobTitle: employee.role,
      reportsTo: employee.managerId,
      reportsToName: people.find((person) => person.id === employee.managerId)?.name,
      department: employee.department,
      site: employee.site,
      changeType: "Joined" as const,
      reason: "Initial appointment",
      changedBy: "Ronke Adebayo",
      subDepartment: employee.team,
      function: employee.department,
      workRegion: SITES.find((site) => site.name === employee.site)?.state,
      workCountry: "Nigeria",
      officeFieldBased: ["Production", "Maintenance", "Warehouse"].includes(employee.department) ? "Field based" as const : "Office based" as const,
      sapCodes: { companyCode: "KM01", personnelArea: `NG${SITES.findIndex((site) => site.name === employee.site) + 1}`, personnelSubarea: employee.team.replace("Team ", "T") },
      workLocation: employee.site,
    };
    const workHistory: WorkHistoryEntry[] = [work];
    if (employee.startDate < "2025-01-01" && i % 4 === 0) {
      const effectiveDate = "2026-01-05";
      workHistory[0] = { ...workHistory[0], endEffectiveDate: addDays(effectiveDate, -1) };
      workHistory.push({ ...work, effectiveDate, changeType: "Transfer", reason: "Organisation alignment", changedBy: "Sani Aliyu" });
    }
    if (employee.exitDate) workHistory.push({ ...work, effectiveDate: employee.exitDate, endEffectiveDate: employee.exitDate, changeType: "Exit", reason: employee.exit?.reason ?? "Other", changedBy: "Ronke Adebayo" });
    const currentPay = totalSalary(employee.salary);
    const salaryHistory: SalaryHistoryEntry[] = [{
      effectiveDate: employee.startDate,
      baseSalary: totalSalary(employee.previousSalary ?? employee.salary),
      salary: { ...(employee.previousSalary ?? employee.salary) },
      payPeriod: "Monthly",
      reason: "Initial appointment",
      changedBy: "Ronke Adebayo",
      grade: employee.grade,
      increasePercent: 0,
    }];
    if (employee.previousSalary) {
      const previousPay = totalSalary(employee.previousSalary);
      salaryHistory.push({
        effectiveDate: "2026-12-01",
        baseSalary: currentPay,
        salary: { ...employee.salary },
        payPeriod: "Monthly",
        reason: "Annual pay review",
        changedBy: "Halima Garba",
        grade: employee.grade,
        increasePercent: previousPay ? Math.round(((currentPay - previousPay) / previousPay) * 10_000) / 100 : 0,
      });
    }
    return {
      ...employee,
      profile: {
        name: {
          prefix: employee.sex === "Woman" ? "Ms" : "Mr",
          firstName,
          middleName,
          lastName,
          fullName: `${firstName} ${middleName} ${lastName}`,
          displayName: employee.name,
        },
        personal: {
          pronouns: employee.sex === "Woman" ? "She/her" : "He/him",
          disabilityStatus: i % 41 === 0 ? "Disability disclosed" : "No known disability",
          veteranStatus: i % 113 === 0 ? "Veteran" : "Not a veteran",
        },
        contacts: {
          work: {
            email: `${employee.id.toLowerCase()}@kolanut.example`,
            mobile: `0801 555 ${String((i * 11 + 101) % 10000).padStart(4, "0")}`,
            phone: `01 555 ${String(1000 + (i % 9000)).padStart(4, "0")}`,
            skype: `live:${employee.id.toLowerCase()}`,
          },
          personal: {
            email: `person${i + 1}@example.invalid`,
            mobile: employee.phone,
            phone: `0802 555 ${String((i * 13 + 207) % 10000).padStart(4, "0")}`,
            skype: `live:${employee.id.toLowerCase()}-personal`,
          },
        },
        identification: {
          nationalId: `SAMPLE-NIN-${String(10_000_000_000 + i)}`,
          passport: `SAMPLE-P${String(1_000_000 + i)}`,
          socialSecurity: `SAMPLE-SSN-${String(100_000 + i)}`,
        },
        family: {
          maritalStatus: married ? "Married" : "Single",
          dependants: i % 5,
          spouse: married ? {
            firstName: FIRST[(i * 5 + 9) % FIRST.length],
            lastName,
            gender: employee.sex === "Woman" ? "Man" : "Woman",
            birthDate: addDays("1970-01-01", 1000 + ((i * 53) % 10_000)),
          } : undefined,
        },
        financial: {
          accountName: employee.name,
          accountType: i % 7 === 0 ? "Savings" : "Current",
          accountCategory: "Employee salary account",
        },
        employment: {
          employmentContract: employee.type === "Contract" ? "Fixed-term employment contract" : employee.type === "Casual" ? "Casual work agreement" : "Open-ended employment contract",
          salaryPayType: "Monthly salary",
          calendar: fullTime ? "Factory six-day calendar" : "Part-time factory calendar",
          ftePercent: fullTime ? 100 : 50,
          weeklyHours: fullTime ? 48 : 24,
          fullTimeWorkingPattern: "Monday-Saturday, 8 hours",
          personalWorkingPattern: fullTime ? "Monday-Saturday, 8 hours" : "Monday-Wednesday, 8 hours",
          actualWorkingPattern: `${employee.team} rotating shift`,
          nonWorkingDayHours: 0,
          reason: "Initial employment terms",
          changedBy: "Ronke Adebayo",
          contractEndDate: employee.type === "Contract" ? addDays(employee.startDate, 730) : undefined,
        },
      },
      workHistory,
      salaryHistory,
    };
  });
}

/**
 * Gives everyone a line manager and an HR business partner.
 * Employees report to a supervisor in their department, supervisors to the department
 * manager, and department managers to the plant manager. Production has no department
 * manager: its supervisors report straight to the plant manager.
 */
function assignManagers(people: Employee[]): Employee[] {
  const by = (id: string) => people.find((p) => p.id === id);
  if (!by(IDS.ceo)) return people;
  const set = (p: Employee, change: Partial<Employee>) => Object.assign(p, change);
  const promote = (p: Employee, role: string, pay: number) => {
    const salary = salaryFromTotal(Math.max(totalSalary(p.salary), ngn(pay)));
    const startDate = p.startDate < "2025-01-01" ? p.startDate : addDays(p.startDate, -900);
    set(p, { role, type: "Permanent", basis: "Full-time", salary, previousSalary: undefined, grade: gradeFor("Permanent", totalSalary(salary)), writtenTerms: true, startDate, serviceDate: startDate, pensionEligible: true, groupLifeCovered: true });
  };
  for (const site of SITES) {
    const { plant, hrbp } = SITE_LEADS[site.name];
    for (const p of people) if (p.site === site.name) p.hrbpId = hrbp;
    for (const department of DEPARTMENTS) {
      const pool = people.filter((p) => p.site === site.name && p.department === department && !NAMED[p.id]);
      if (!pool.length) continue;
      const ready = pool.filter((p) => p.status === "Active" && p.nationality === "Nigerian" && p.startDate < "2026-10-01").sort((a, b) => totalSalary(b.salary) - totalSalary(a.salary));
      let above = plant;
      if (department !== "Production") {
        const head = ready.shift();
        if (head) { promote(head, `${department} manager`, 300_000); head.managerId = plant; above = head.id; }
      }
      const supervisors = ready.splice(0, Math.ceil(pool.length / 30));
      for (const s of supervisors) { promote(s, `${department} supervisor`, 150_000); s.managerId = above; }
      const leaders = supervisors.map((s) => s.id);
      if (department === "Production" && site.name === SITES[0].name) leaders.unshift(IDS.supervisor);
      pool.filter((p) => !p.managerId).forEach((p, n) => { p.managerId = leaders[n % leaders.length] ?? above; });
    }
  }
  for (const [id, managerId] of Object.entries(NAMED_MANAGERS)) set(by(id)!, { managerId });
  set(by(IDS.hr)!, { hrbpId: undefined });
  return people;
}

export function makeExtras(employees: Employee[]): Extra[] {
  const rnd = random(5);
  const out: Extra[] = [];
  for (const w of employees) {
    if (w.status !== "Active" || w.startDate > "2026-12-10") continue;
    const r = rnd();
    if (r < 0.03) out.push({ id: `x${out.length}`, employeeId: w.id, kind: r < 0.014 ? "Overtime, petty cash" : "Overtime, with salary", amount: ngn(2_000 + Math.floor(rnd() * 9) * 500), note: "Weekend loading", period: "2026-12" });
    else if (r > 0.994) out.push({ id: `x${out.length}`, employeeId: w.id, kind: "Advance repayment", amount: rateOf(totalSalary(w.salary), r > 0.9985 ? 0.3 : 0.1), note: "Salary advance", period: "2026-12" });
  }
  return out;
}

/** A small December exception sheet with valid adjustments and typical import mistakes. */
export function makePendingInputs(employees: Employee[]): PayrollInputRow[] {
  const rows: PayrollInputRow[] = [];
  const eligible = employees.filter((w) => w.status === "Active" && w.startDate <= "2026-12-31");
  let line = 2;
  const add = (employeeId: string, change: Partial<PayrollInputRow>) => {
    rows.push(Object.assign(emptyInput(employeeId, "2026-12", line++, "December sample"), change));
  };
  eligible.slice(0, 12).forEach((w, i) => {
    if (i % 4 === 0) add(w.id, { unpaidDays: 1, note: "Approved unpaid absence" });
    else if (i % 4 === 1) add(w.id, { halfPayDays: 1, note: "Approved half-pay absence" });
    else if (i % 4 === 2) add(w.id, { overtimeOnPayroll: ngn(2_500), note: "Weekend loading" });
    else add(w.id, { advanceRepayment: ngn(5_000), note: "Salary advance" });
  });
  add(eligible[0].id, { bonus: ngn(10_000), note: "Duplicate row for validation" });
  add("KM-09871", { overtimeOnPayroll: ngn(2_500), note: "Unknown employee for validation" });
  add(eligible[12].id, { overtimeOnPayroll: -ngn(500), note: "Invalid amount for validation" });
  add(eligible[13].id, { unpaidDays: 999, note: "Invalid days for validation" });
  add(eligible[14].id, { bonus: ngn(5_000) });
  return rows;
}

/** A finished leave of so many working days, with its last day worked out. */
function taken(policy: LeaveUse["policy"], from: string, days: number): LeaveUse {
  let to = from;
  while (countDays(from, to, "working") < days) to = addDays(to, 1);
  return { policy, from, to, days };
}

/** Annual and sick leave already taken in 2026. */
export function makeLeaveUsed(employees: Employee[]): Record<string, LeaveUse[]> {
  const rnd = random(88);
  const out: Record<string, LeaveUse[]> = {};
  for (const w of employees) {
    const uses: LeaveUse[] = [];
    if (w.startDate < "2025-12-01") {
      const most = w.type === "Permanent" ? 20 : w.type === "Contract" ? 12 : 6;
      const days = w.id === IDS.employee ? 12 : Math.min(most, Math.floor(rnd() * (most + 4)));
      if (days) uses.push(taken("annual", addDays("2026-04-06", Math.floor(rnd() * 26) * 7), days));
    }
    if (rnd() < 0.2) uses.push(taken("sick", addDays("2026-02-02", Math.floor(rnd() * 8) * 7), 1 + Math.floor(rnd() * 4)));
    if (uses.length) out[w.id] = uses;
  }
  return out;
}

export interface SeedLeave { request: LeaveRequest; status: "Waiting" | "Approved" | "Rejected"; reason?: string }

/** Requests in Segun Ojo's team, so one manager's page shows every stage, plus a few elsewhere. */
export function makeLeaveRequests(employees: Employee[]): SeedLeave[] {
  const served = employees.filter((e) => e.status === "Active" && e.startDate < "2025-06-01" && e.id !== IDS.employee && e.id !== IDS.casual);
  const team = employees.filter((e) => e.status === "Active" && e.managerId === IDS.supervisor && e.startDate < "2025-12-01" && e.id !== IDS.employee && e.id !== IDS.casual);
  const father = team.slice(1, -5).find((e) => e.sex === "Man") ?? employees.find((e) => e.status === "Active" && e.managerId === IDS.supervisor && e.sex === "Man" && !team.includes(e) && e.startDate < "2026-06-01" && e.id !== IDS.casual)!;
  const ikeja = served.filter((e) => e.site === IKEJA && e.type !== "Casual");
  const ask = (e: Employee, policy: LeaveRequest["policy"], from: string, to: string, status: SeedLeave["status"] = "Approved", reason?: string, hasDocument = true, half?: LeaveRequest["half"]): SeedLeave => ({ status, reason, request: { employeeId: e.id, policy, from, to, hasDocument, half, days: half ? 0.5 : countDays(from, to, policy === "maternity" ? "calendar" : "working") } });
  const women = ikeja.filter((e) => e.sex === "Woman");
  return [
    ask(team[0], "annual", "2027-01-11", "2027-01-14", "Waiting"),
    ask(father, "paternity", "2027-01-04", "2027-01-08", "Waiting", undefined, false),
    ask(team.at(-1)!, "bereavement", "2027-01-05", "2027-01-05", "Waiting", undefined, true, "Morning"),
    ask(team.at(-2)!, "annual", "2026-12-28", "2026-12-31"),
    ask(team.at(-3)!, "annual", "2027-01-18", "2027-01-20"),
    ask(team.at(-4)!, "extended-sick", "2026-12-07", "2026-12-19"),
    ask(team.at(-5)!, "annual", "2026-12-21", "2026-12-24", "Rejected", "Two operators are already away that week"),
    ask(women[3], "maternity", "2027-01-18", "2027-04-11", "Waiting"),
    ask(women[12], "maternity", "2026-10-05", "2026-12-27"),
    ask(ikeja[8], "marriage", "2027-01-25", "2027-01-29"),
  ];
}

const GOAL_SETS = [
  ["Meet the daily output target", "Keep rejected items under 2%", "Follow every safety rule"],
  ["Finish work orders on time", "Cut machine stoppages", "Train one colleague"],
  ["Keep records correct and up to date", "Close monthly tasks by the deadline", "Answer staff requests within two days"],
];

const PEACE_OBJECTIVES = [
  ["Respond faster to BMS alarms", "Cut repeat critical alarms by 18% through sensor checks and escalation.", 4],
  ["Maintain production HVAC controls", "Completed all planned controller checks with no missed monthly inspection.", 4],
  ["Calibrate critical plant sensors", "Calibrated 42 temperature and pressure sensors on the approved schedule.", 3],
  ["Reduce avoidable energy use", "Identified out-of-hours compressed-air waste and helped reduce baseline use by 7%.", 4],
  ["Document infrastructure changes", "Kept BMS graphics, panel schedules and change records current for each project.", 3],
  ["Coach operators on BMS routines", "Coached eight operators on alarm acknowledgement and safe restart routines.", 5],
] as const;

const PEACE_NEXT_YEAR = [
  ["Upgrade the BMS historian", "Replace the unsupported historian and migrate essential plant trend data.", "Retain twelve months of reliable trend history with no loss during migration."],
  ["Improve energy visibility", "Create line-level energy dashboards for daily production meetings.", "Give every production line a daily energy baseline and exception view."],
  ["Strengthen backup controls", "Test manual fallback and backup power for critical BMS panels.", "Complete quarterly fallback tests with documented corrective actions."],
  ["Build operator capability", "Extend practical BMS and infrastructure training to all shift teams.", "Train and assess at least two BMS responders on every shift."],
] as const;

const competencyExample = (index: number) => [
  "Owned recurring plant issues and closed the agreed corrective actions.",
  "Resolved internal customer requests and explained operational trade-offs clearly.",
  "Coordinated with maintenance, production and contractors on shared priorities.",
  "Used trend data and root-cause analysis to improve daily decisions.",
  "Completed planned technical learning and shared the lessons with colleagues.",
][index];

/** Company rule: casual staff have no yearly performance review. */
export const inYearlyReview = (w: Employee) => w.status === "Active" && w.type !== "Casual" && w.startDate < "2026-07-01";

export function makeReviews(employees: Employee[]): Review[] {
  const rnd = random(303);
  const boundedRating = (value: number): Rating => Math.max(1, Math.min(5, Math.round(value))) as Rating;
  return employees.filter(inYearlyReview).map((w): Review => {
    const peace = w.id === IDS.employee;
    const set = peace ? PEACE_OBJECTIVES.map(([goal]) => goal) : GOAL_SETS[["Production", "Packaging", "Warehouse"].includes(w.department) ? 0 : ["Maintenance", "Quality"].includes(w.department) ? 1 : 2];
    const r = peace ? 0.05 : rnd();
    const stage: Review["stage"] = r < 0.12 ? "Self-review" : r < 0.35 ? "Manager review" : "Done";
    const level = 2.2 + rnd() * 2.2;
    const weights = peace ? [25, 20, 15, 15, 15, 10] : [50, 30, 20];
    const goals = set.map((text, n) => ({ text, weight: weights[n], score: stage === "Done" ? boundedRating(level + rnd() * 1.6 - 0.8) : undefined }));
    const base = createDefaultAssessment(w.id, 2026);
    const objectives = Array.from({ length: peace ? 10 : 3 }, (_, index) => {
      const seeded = peace ? PEACE_OBJECTIVES[index] : undefined;
      const goal = set[index] ?? "";
      return {
        id: `objective-${index + 1}`,
        goal,
        achievement: goal ? seeded?.[1] ?? `Delivered the goal with consistent handovers and reliable records.` : "",
        selfRating: goal ? seeded?.[2] ?? boundedRating(level + (index % 2 ? -0.3 : 0.3)) : undefined,
        managerRating: stage === "Done" ? goals[index]?.score as Rating | undefined : undefined,
        managerComment: stage === "Done" ? "Evidence reviewed and outcome agreed." : undefined,
      };
    });
    const selfSubmittedAt = stage === "Self-review" ? undefined : "2026-12-18T09:00:00.000Z";
    const managerSubmittedAt = stage === "Done" ? "2026-12-22T09:00:00.000Z" : undefined;
    return {
      ...base,
      stage,
      goals,
      objectives,
      competencies: COMPETENCIES.map(({ id }, index) => ({
        competency: id,
        examples: competencyExample(index),
        selfRating: boundedRating(level + (index % 3 - 1) * 0.25),
        managerRating: stage === "Done" ? boundedRating(level + (index % 2 ? 0 : 0.4)) : undefined,
        managerComment: stage === "Done" ? "Examples support the agreed assessment." : undefined,
      })),
      nextYearGoals: peace ? PEACE_NEXT_YEAR.map(([title, description, intendedOutcome], index) => ({ id: `next-${index + 1}`, title, description, intendedOutcome })) : [{ id: "next-1", title: "Strengthen core technical skills", description: "Complete one relevant course and apply the learning to a live work process.", intendedOutcome: "Demonstrate the improved process in a team handover." }],
      overallSelfRating: boundedRating(level),
      overallManagerRating: stage === "Done" ? rate(goals) ?? undefined : undefined,
      selfComment: stage === "Self-review" ? undefined : "I met my main target and helped train new staff.",
      managerComment: stage === "Done" ? "Reliable through the year. Agreed one skill to improve." : undefined,
      selfSubmittedAt,
      managerSubmittedAt,
      version: stage === "Self-review" ? 1 : stage === "Manager review" ? 2 : 3,
      rating: rate(goals) ?? undefined,
    };
  });
}
