import { Fragment, lazy, Suspense, useEffect, useState, type ReactNode } from "react";
import { useSession } from "./auth/session";
import { Reports } from "./screens/reports";
import { PayrollInputs } from "./screens/payroll-inputs";
import { Extras } from "./screens/extras";
import { Files } from "./screens/files";
import { Home } from "./screens/home";
import { Payroll } from "./screens/payroll";
import { Payslips } from "./screens/payslips";
import { Exits } from "./screens/exits";
import { LettersSent, Organisation } from "./screens/people";
import { Shifts } from "./screens/shifts";
import { Approvals, useInbox } from "./screens/approvals";
import { Compensation } from "./screens/compensation";
import { Leave } from "./screens/leave";
import { Me } from "./screens/me";
import { Performance } from "./screens/performance";
import { ReviewScreen, ScreenQuestions } from "./screens/review";
import { PilotAdmin } from "./screens/pilot-admin";
import { EmployeeProfile, Employees } from "./screens/employees";
import { may, type Permission } from "./state/permissions";
import type { ModuleId } from "./settings/defaults";
import { useStore } from "./state/store";
import { Notice, Page } from "./ui/kit";

const Settings = lazy(() => import("./screens/settings").then((module) => ({ default: module.Settings })));
import { OrgChart } from "./screens/chart";

interface Screen { route: string; name: string; needs?: Permission; module?: ModuleId; view: ReactNode }
const GROUPS: { name: string; screens: Screen[] }[] = [
  { name: "Home", screens: [
    { route: "home", name: "Overview", needs: "See employees", view: <Home /> },
    { route: "me", name: "My page", view: <Me /> },
    { route: "approvals", name: "Approvals", needs: "Approve requests", view: <Approvals /> },
  ] },
  { name: "People", screens: [
    { route: "employees", name: "Employees", needs: "See employees", view: <Employees /> },
    { route: "chart", name: "Org chart", view: <OrgChart /> },
    { route: "organisation", name: "Departments", needs: "See employees", view: <Organisation /> },
    { route: "letters", name: "Letters", needs: "Issue letters", view: <LettersSent /> },
    { route: "exits", name: "Exits", needs: "See employees", view: <Exits /> },
  ] },
  { name: "Time", screens: [
    { route: "leave", name: "Leave and calendar", needs: "See employees", view: <Leave /> },
    { route: "shifts", name: "Shifts", needs: "Set shifts", module: "shifts", view: <Shifts /> },
  ] },
  { name: "Performance and pay", screens: [
    { route: "performance", name: "Yearly performance", needs: "See employees", module: "performance", view: <Performance /> },
    { route: "compensation", name: "Compensation", needs: "See company payroll", module: "compensation", view: <Compensation /> },
  ] },
  { name: "Payroll", screens: [
    { route: "inputs", name: "Monthly inputs", needs: "Approve payroll inputs", module: "payroll", view: <PayrollInputs /> },
    { route: "extras", name: "Overtime and extras", needs: "Enter overtime and extras", module: "payroll", view: <Extras /> },
    { route: "payroll", name: "Payroll", needs: "See company payroll", module: "payroll", view: <Payroll /> },
    { route: "payslips", name: "Payslips", needs: "See company payroll", module: "payroll", view: <Payslips /> },
    { route: "files", name: "Payment files", needs: "See company payroll", module: "payroll", view: <Files /> },
  ] },
  { name: "Company", screens: [
    { route: "reports", name: "Reports", needs: "See employees", view: <Reports /> },
    { route: "settings", name: "Settings", needs: "Change settings", view: <Settings /> },
    { route: "review", name: "Specialist review", view: <ReviewScreen /> },
    { route: "pilot", name: "Pilot organiser", view: <PilotAdmin /> },
  ] },
];
const SCREENS = GROUPS.flatMap((group) => group.screens);

function useRoute() {
  const read = () => {
    try { return decodeURIComponent(location.hash.slice(1)) || "home"; }
    catch { return "home"; }
  };
  const [route, setRoute] = useState(read);
  useEffect(() => {
    const on = () => { setRoute(read()); window.scrollTo(0, 0); };
    addEventListener("hashchange", on);
    return () => removeEventListener("hashchange", on);
  }, []);
  return route;
}

export function App() {
  const { state, dispatch, org } = useStore();
  const session = useSession();
  const start = may(state, "See employees") ? "home" : "me";
  const inbox = useInbox();
  const hash = useRoute();
  const [menuOpen, setMenuOpen] = useState(false);
  const route = hash === "home" ? start : hash;
  const employeeId = route.startsWith("employee-") ? route.slice("employee-".length) : null;
  const slipId = route.startsWith("payslip-") ? route.slice(8) : null;
  const chartId = route.startsWith("chart-") ? route.slice(6) : null;
  const listFilter = route.startsWith("employees-") ? route.slice("employees-".length) : null;
  const section = route.startsWith("settings-") ? route.slice(9) : undefined;
  const base = section ? "settings" : chartId ? "chart" : employeeId || listFilter ? "employees" : slipId ? "payslips" : SCREENS.some((screen) => screen.route === route) ? route : start;
  const screen = SCREENS.find((candidate) => candidate.route === base)!;
  const allowed = (candidate: Screen) => (candidate.route !== "pilot" || !!session.admin) && (!candidate.module || state.settings.modules[candidate.module]) && (!candidate.needs || may(state, candidate.needs) || (candidate.route === "approvals" && org.reports(state.user.employeeId).length > 0) || (candidate.route === "payslips" && (!slipId || slipId === state.user.employeeId)) || (candidate.route === "employees" && employeeId === state.user.employeeId));
  const active = state.users.filter((user) => user.status === "Active");
  const people = active.some((user) => user.employeeId === state.user.employeeId) ? active : [state.user, ...active];

  useEffect(() => { setMenuOpen(false); }, [hash]);
  useEffect(() => {
    const close = (event: KeyboardEvent) => { if (event.key === "Escape") setMenuOpen(false); };
    addEventListener("keydown", close);
    document.body.classList.toggle("nav-open", menuOpen);
    return () => { removeEventListener("keydown", close); document.body.classList.remove("nav-open"); };
  }, [menuOpen]);

  return (
    <div className="app">
      <a className="skip" href="#main" onClick={(event) => { event.preventDefault(); document.getElementById("main")?.focus(); }}>Skip to content</a>
      {menuOpen && <button className="side-backdrop" aria-label="Close navigation" onClick={() => setMenuOpen(false)} />}
      <nav id="app-sidebar" className={`side${menuOpen ? " open" : ""}`} aria-label="Main navigation">
        <div className="brand"><span className="brand-mark" aria-hidden="true">mH</span><span className="brand-copy"><b>mboaHR</b><small>People operations, built for Africa</small></span><button className="side-close quiet" aria-label="Close navigation" onClick={() => setMenuOpen(false)}>×</button></div>
        <div className="side-groups">{GROUPS.map((group) => group.screens.some(allowed) && <section key={group.name}><h2>{group.name}</h2>{group.screens.filter(allowed).map((candidate) => <a key={candidate.route} href={`#${candidate.route}`} aria-current={candidate.route === base ? "page" : undefined}>{candidate.name}{candidate.route === "approvals" && inbox.total > 0 && <b className="tally">{inbox.total}</b>}</a>)}</section>)}</div>
        <p className="side-note">{state.settings.company.legalName}<br />Nigeria · Fake-data pilot</p>
      </nav>
      <div className="body">
        <header className="top">
          <div className="top-context"><button className="nav-toggle quiet" aria-label={menuOpen ? "Close navigation" : "Open navigation"} aria-expanded={menuOpen} aria-controls="app-sidebar" onClick={() => setMenuOpen(!menuOpen)}><span aria-hidden="true">☰</span><span>Menu</span></button><p><b><span className="crumb">{GROUPS.find((group) => group.screens.includes(screen))?.name} / </span>{screen.name}</b><span>Fake employee data only</span></p></div>
          <span className="actions account">{session.demo && <label className="role-select">See the app as<select id="acting-as" value={state.user.employeeId} onChange={(event) => dispatch({ type: "switchUser", employeeId: event.target.value })}>{people.map((user) => <option key={user.employeeId} value={user.employeeId}>{user.label}: {user.name}</option>)}</select></label>}{session.email && <><span className="avatar" aria-hidden="true">{state.user.name.split(" ").map((part) => part[0]).join("").slice(0, 2)}</span><span className="account-copy"><b>{state.user.name}</b><small>{session.email}</small></span><button className="quiet" onClick={session.signOut}>Sign out</button></>}</span>
        </header>
        <main id="main" tabIndex={-1}>
          <Suspense fallback={<p role="status">Loading this screen…</p>}>
            {!allowed(screen) ? <Page title={screen.name}><Notice>{screen.module && !state.settings.modules[screen.module] ? "This module is turned off in Settings." : "This screen isn't part of your role."}</Notice></Page>
              : employeeId ? <EmployeeProfile key={employeeId} id={employeeId} /> : base === "employees" ? <Employees key={`${state.user.employeeId}-${listFilter ?? ""}`} startWith={listFilter ?? undefined} /> : slipId ? <Payslips id={slipId} /> : base === "chart" ? <OrgChart key={state.user.employeeId} id={chartId ?? undefined} /> : base === "settings" ? <Settings key={state.user.employeeId} section={section} /> : <Fragment key={state.user.employeeId}>{screen.view}</Fragment>}
          </Suspense>
          {allowed(screen) && <ScreenQuestions key={base} route={base} />}
        </main>
      </div>
    </div>
  );
}
