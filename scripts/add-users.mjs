/**
 * Creates sign-in accounts from a list, and links each one to an employee.
 *
 *   gcloud auth application-default login
 *   GOOGLE_CLOUD_PROJECT=your-project npm run add-users -- users.csv [active-employees.csv] [report.json]
 *
 * users.csv has one person per line: email,employee_id
 * The optional active registry has one employee_id per line. Completed rows in the JSON report are skipped on rerun.
 * No passwords pass through here. People choose their own with "First time here" on the sign-in screen.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { validateActiveEmployeeCsv, validateUserCsv } from "./user-validation.mjs";

const rowKey = (row) => `${row.email.toLowerCase()}\0${row.employeeId.toUpperCase()}`;
const errorMessage = (error) => error?.code ?? error?.message ?? String(error);

function loadReport(file, source) {
  if (!existsSync(file)) return { version: 1, source, rows: [] };
  let report;
  try {
    report = JSON.parse(readFileSync(file, "utf8"));
  } catch (error) {
    throw new Error(`Could not read report ${file}: ${errorMessage(error)}`);
  }
  if (report?.version !== 1 || !Array.isArray(report.rows)) throw new Error(`Report ${file} is not a supported add-users report`);
  if (report.source !== source) throw new Error(`Report ${file} belongs to a different input file`);
  return report;
}

function saveReport(file, report) {
  mkdirSync(dirname(file), { recursive: true });
  report.updatedAt = new Date().toISOString();
  const temporary = `${file}.${process.pid}.tmp`;
  writeFileSync(temporary, `${JSON.stringify(report, null, 2)}\n`);
  renameSync(temporary, file);
}

async function main() {
  const file = process.argv[2];
  const registryFile = process.argv[3];
  if (!file || process.argv.length > 5) {
    console.error("Usage: npm run add-users -- users.csv [active-employees.csv] [report.json]");
    process.exitCode = 1;
    return;
  }

  let activeEmployeeIds;
  const registryErrors = [];
  if (registryFile) {
    const registry = validateActiveEmployeeCsv(readFileSync(registryFile, "utf8"));
    activeEmployeeIds = registry.employeeIds;
    registryErrors.push(...registry.errors);
  }
  const validation = validateUserCsv(readFileSync(file, "utf8"), activeEmployeeIds);
  if (validation.errors.length || registryErrors.length) {
    console.error("Nothing was changed. Fix these lines first:");
    for (const issue of validation.errors) console.error(`Line ${issue.line}: ${issue.message}`);
    for (const issue of registryErrors) console.error(`Active registry line ${issue.line}: ${issue.message}`);
    process.exitCode = 1;
    return;
  }

  const concurrency = Number(process.env.ADD_USERS_CONCURRENCY ?? 4);
  if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > 20) {
    console.error("ADD_USERS_CONCURRENCY must be a whole number from 1 to 20. Nothing was changed.");
    process.exitCode = 1;
    return;
  }

  const source = resolve(file);
  const reportFile = resolve(process.argv[4] ?? `${file}.report.json`);
  const previous = loadReport(reportFile, source);
  const complete = new Map(previous.rows
    .filter((row) => row && typeof row === "object" && row.status === "complete" && typeof row.email === "string" && typeof row.employeeId === "string")
    .map((row) => [rowKey(row), row]));
  const report = {
    version: 1,
    source,
    updatedAt: new Date().toISOString(),
    rows: validation.rows.map((row) => complete.has(rowKey(row)) ? { ...complete.get(rowKey(row)), ...row } : { ...row, status: "pending" }),
  };
  const pending = [];
  report.rows.forEach((row, index) => {
    if (row.status === "complete") console.log(`${row.email} is already complete; skipping`);
    else pending.push(index);
  });
  saveReport(reportFile, report);
  if (!pending.length) {
    console.log(`All ${report.rows.length} rows were already complete. Report: ${reportFile}`);
    return;
  }

  const [{ applicationDefault, initializeApp }, { getAuth }] = await Promise.all([import("firebase-admin/app"), import("firebase-admin/auth")]);
  initializeApp({ projectId: process.env.GOOGLE_CLOUD_PROJECT, ...(process.env.FIREBASE_AUTH_EMULATOR_HOST ? {} : { credential: applicationDefault() }) });
  const auth = getAuth();
  let next = 0;
  let failures = 0;

  async function worker() {
    while (next < pending.length) {
      const index = pending[next++];
      const row = validation.rows[index];
      report.rows[index] = { ...row, status: "running" };
      saveReport(reportFile, report);
      try {
        let created = false;
        const user = await auth.getUserByEmail(row.email).catch((error) => {
          if (error.code !== "auth/user-not-found") throw error;
          created = true;
          return auth.createUser({ email: row.email });
        });
        await auth.setCustomUserClaims(user.uid, { ...(user.customClaims ?? {}), employeeId: row.employeeId });
        await auth.revokeRefreshTokens(user.uid);
        report.rows[index] = { ...row, status: "complete", uid: user.uid, action: created ? "created" : "updated", completedAt: new Date().toISOString() };
        saveReport(reportFile, report);
        console.log(`${row.email} is ${row.employeeId}`);
      } catch (error) {
        failures += 1;
        report.rows[index] = { ...row, status: "failed", error: errorMessage(error), failedAt: new Date().toISOString() };
        saveReport(reportFile, report);
        console.error(`${row.email}: ${errorMessage(error)}`);
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, pending.length) }, () => worker()));
  console.log(`${report.rows.length - failures} complete, ${failures} failed. Report: ${reportFile}`);
  if (failures) process.exitCode = 1;
}

main().catch((error) => {
  console.error(errorMessage(error));
  process.exitCode = 1;
});
