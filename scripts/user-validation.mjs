const EMAIL = /^\S+@\S+\.\S+$/;
const EMPLOYEE_ID = /^KM-\d{5}$/;

const fields = (line) => line.split(",").map((field) => field.trim());
const error = (line, message) => ({ line, message });

export function validateUserCsv(text, activeEmployeeIds) {
  const rows = [];
  const errors = [];
  const emails = new Map();
  const employeeIds = new Map();
  const active = activeEmployeeIds
    ? new Set(Array.from(activeEmployeeIds, (id) => id.toUpperCase()))
    : null;
  let first = true;

  for (const [index, original] of text.replace(/^\uFEFF/, "").split(/\r?\n/).entries()) {
    const line = index + 1;
    if (!original.trim()) continue;
    const columns = fields(original);
    if (first && columns.length === 2 && columns[0].toLowerCase() === "email" && columns[1].toLowerCase() === "employee_id") {
      first = false;
      continue;
    }
    first = false;
    if (columns.length !== 2) {
      errors.push(error(line, `expected 2 columns (email,employee_id), found ${columns.length}`));
      continue;
    }

    const email = columns[0].toLowerCase();
    const employeeId = columns[1].toUpperCase();
    const row = { line, email, employeeId };
    rows.push(row);

    if (!EMAIL.test(email)) errors.push(error(line, `invalid email: ${columns[0] || "(empty)"}`));
    if (!EMPLOYEE_ID.test(employeeId)) errors.push(error(line, `invalid employee ID: ${columns[1] || "(empty)"}`));
    if (emails.has(email)) errors.push(error(line, `duplicate email (first used on line ${emails.get(email)}): ${email}`));
    else emails.set(email, line);
    if (employeeIds.has(employeeId)) errors.push(error(line, `duplicate employee ID (first used on line ${employeeIds.get(employeeId)}): ${employeeId}`));
    else employeeIds.set(employeeId, line);
    if (active && !active.has(employeeId)) errors.push(error(line, `employee is not in the active registry: ${employeeId}`));
  }

  if (!rows.length && !errors.length) errors.push(error(1, "no user rows found"));
  return { rows, errors };
}

export function validateActiveEmployeeCsv(text) {
  const employeeIds = [];
  const errors = [];
  const seen = new Map();
  let first = true;

  for (const [index, original] of text.replace(/^\uFEFF/, "").split(/\r?\n/).entries()) {
    const line = index + 1;
    if (!original.trim()) continue;
    const columns = fields(original);
    if (first && columns.length === 1 && columns[0].toLowerCase() === "employee_id") {
      first = false;
      continue;
    }
    first = false;
    if (columns.length !== 1) {
      errors.push(error(line, `expected 1 column (employee_id), found ${columns.length}`));
      continue;
    }

    const employeeId = columns[0].toUpperCase();
    employeeIds.push(employeeId);
    if (!EMPLOYEE_ID.test(employeeId)) errors.push(error(line, `invalid employee ID: ${columns[0] || "(empty)"}`));
    if (seen.has(employeeId)) errors.push(error(line, `duplicate employee ID (first used on line ${seen.get(employeeId)}): ${employeeId}`));
    else seen.set(employeeId, line);
  }

  if (!employeeIds.length && !errors.length) errors.push(error(1, "no active employee IDs found"));
  return { employeeIds, errors };
}
