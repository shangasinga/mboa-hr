import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { StoreProvider, useStore } from "../state/store";
import { STARTING_SETTINGS } from "../settings/defaults";
import { USERS } from "../state/permissions";
import { Field, Notice } from "../ui/kit";
import { createBootstrapAdmin, loadReviewer, touchSession } from "../pilot/cloud";
import type { Reviewer } from "../pilot/schema";
import * as firebase from "./firebase";
import { SessionContext } from "./session";

const knownEmployee = (employeeId?: string) => {
  const knownUser = employeeId ? USERS.find((user) => user.employeeId === employeeId) : undefined;
  const employeeNumber = employeeId?.startsWith("KM-") ? Number(employeeId.slice(3)) : 0;
  return knownUser ? knownUser.status === "Active" : !!employeeId && /^KM-\d{5}$/.test(employeeId) && employeeNumber >= 1 && employeeNumber <= 5200;
};

/** Shows the app only after Firebase says who the person is and that they may review the fake-data pilot. */
export default function SignInGate({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<firebase.SignInStatus | undefined>(undefined);
  const [reviewer, setReviewer] = useState<Reviewer | null | undefined>(undefined);
  const [accessProblem, setAccessProblem] = useState("");
  useEffect(() => firebase.watchSignIn(setStatus), []);
  const who = status?.who;
  useEffect(() => {
    let stopped = false;
    setReviewer(undefined);
    setAccessProblem("");
    // Stays undefined while signed out, so the next person sees "Checking" and not a flash of "No access yet".
    if (!who?.email) { if (who) setReviewer(null); return; }
    void (async () => {
      try {
        let next = await loadReviewer(who.email);
        if (!next) {
          try { next = await createBootstrapAdmin(who.email); } catch { next = null; }
        }
        if (!stopped) setReviewer(next);
      } catch {
        if (!stopped) { setReviewer(null); setAccessProblem("We couldn't check your reviewer access. Check your connection and try again."); }
      }
    })();
    return () => { stopped = true; };
  }, [who?.email, who?.emailVerified, who?.uid]);

  if (status === undefined || (who && reviewer === undefined && !accessProblem)) return <p className="gate-wait" role="status">Checking your sign-in…</p>;
  if (status.problem) return <Gate title="Sign-in check failed"><div role="alert"><Notice tone="alert">{status.problem}</Notice></div><button onClick={() => { void firebase.leave(); }}>Try again</button></Gate>;
  if (!who) return <SignIn />;
  if (accessProblem) return <Gate title="Access check failed"><div role="alert"><Notice tone="alert">{accessProblem}</Notice></div><button onClick={() => firebase.leave()}>Use another account</button></Gate>;
  const employeeId = reviewer?.employeeId || who.employeeId;
  const reviewerActive = reviewer?.status === "active";
  const staff = !reviewerActive && knownEmployee(who.employeeId);
  if (!reviewerActive && !staff) return <Gate title="No access yet"><p>{who.email} isn't on the reviewer list for this fake-data pilot. Ask the pilot organiser to add you.</p><button onClick={() => firebase.leave()}>Use another account</button></Gate>;
  const startAs = staff ? who.employeeId : employeeId && knownEmployee(employeeId) ? employeeId : undefined;
  const session = {
    demo: reviewerActive,
    email: who.email,
    uid: who.uid,
    admin: reviewerActive && reviewer?.role === "admin",
    signOut: () => { location.hash = ""; void firebase.leave(); },
  };
  return (
    <SessionContext.Provider value={session}>
      <StoreProvider key={`${who.uid}-${startAs ?? "reviewer"}`} startAs={startAs}>
        <SignOutWhenIdle />
        {reviewerActive && <RememberSession uid={who.uid} email={who.email} />}
        {children}
      </StoreProvider>
    </SessionContext.Provider>
  );
}

const Gate = ({ title, children }: { title: string; children: ReactNode }) => <main className="gate"><section><p className="gate-brand">mboaHR <small>People operations, built for Africa</small></p><h1>{title}</h1>{children}</section></main>;

function SignIn() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [sent, setSent] = useState(false);
  const run = async (task: () => Promise<unknown>) => { setBusy(true); setProblem(""); setSent(false); try { await task(); } catch (e) { setProblem(firebase.explain(e)); } finally { setBusy(false); } };
  const submit = (e: FormEvent) => { e.preventDefault(); void run(() => firebase.withPassword(email.trim(), password)); };
  const reset = () => {
    if (!email.trim()) return setProblem("Enter your work email first.");
    // The same answer whether or not the account exists.
    void run(async () => { try { await firebase.sendReset(email.trim()); } catch (e) { if (!/user-not-found|invalid-email/.test((e as { code?: string }).code ?? "")) throw e; } setSent(true); });
  };
  return (
    <Gate title="Sign in">
      {problem && <div role="alert"><Notice tone="alert">{problem}</Notice></div>}
      {sent && <div role="status"><Notice>If this email has an account, a link to choose a new password is on its way.</Notice></div>}
      {STARTING_SETTINGS.security.google && <>
        <p>Continue with Google does not use the email and password boxes.</p>
        <button type="button" disabled={busy} onClick={() => run(firebase.withGoogle)}>{busy ? "One moment…" : "Continue with Google"}</button>
        <p className="gate-or">or use email and password</p>
      </>}
      <form onSubmit={submit}>
        <Field label="Work email"><input id="email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required /></Field>
        <Field label="Password"><input id="password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required /></Field>
        <button className={STARTING_SETTINGS.security.google ? "quiet" : undefined} disabled={busy}>{busy ? "One moment…" : "Sign in"}</button>
      </form>
      <button className="link" type="button" disabled={busy} onClick={reset}>First time here, or forgot your password?</button>
    </Gate>
  );
}

function SignOutWhenIdle() {
  const minutes = useStore().state.settings.security.idleMinutes;
  useEffect(() => {
    let last = Date.now();
    const active = () => { last = Date.now(); };
    const events = ["pointerdown", "keydown", "scroll"];
    for (const e of events) addEventListener(e, active, { capture: true, passive: true });
    const timer = setInterval(() => { if (Date.now() - last > minutes * 60_000) void firebase.leave(); }, 5_000);
    return () => { clearInterval(timer); for (const e of events) removeEventListener(e, active, { capture: true }); };
  }, [minutes]);
  return null;
}

function RememberSession({ uid, email }: { uid: string; email: string }) {
  const { state } = useStore();
  useEffect(() => {
    const route = () => decodeURIComponent(location.hash.slice(1) || "home").slice(0, 40);
    void touchSession(uid, email, route(), state.user.role, true).catch(() => {});
    const on = () => { void touchSession(uid, email, route(), state.user.role, false).catch(() => {}); };
    addEventListener("hashchange", on);
    const timer = window.setInterval(on, 60_000);
    return () => { removeEventListener("hashchange", on); clearInterval(timer); };
  }, [uid, email, state.user.role]);
  return null;
}
