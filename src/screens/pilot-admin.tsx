import { useEffect, useState, type FormEvent } from "react";
import { useSession } from "../auth/session";
import { QUESTIONS } from "../pilot/questions";
import { reviewerEmail, validEmployeeId, validReviewerEmail, type Reviewer } from "../pilot/schema";
import { Badge, ConfirmButton, DataTable, Field, Notice, Page, useToast } from "../ui/kit";

type FeedbackRow = { uid: string; email: string; demoRole: string; answered: number; submitted: boolean; answers: Record<string, string>; updatedAt: string };
type SessionRow = { uid: string; email: string; lastRoute: string; demoRole: string; lastSeenAt: string };

export function PilotAdmin() {
  const session = useSession();
  const toast = useToast();
  const [tab, setTab] = useState<"Feedback" | "Reviewers" | "Sessions">("Feedback");
  const [reviewers, setReviewers] = useState<Reviewer[]>([]);
  const [feedback, setFeedback] = useState<FeedbackRow[]>([]);
  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [open, setOpen] = useState<FeedbackRow | null>(null);
  const [problem, setProblem] = useState("");
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [role, setRole] = useState<Reviewer["role"]>("reviewer");
  const [employeeId, setEmployeeId] = useState("");

  const refresh = async () => {
    const cloud = await import("../pilot/cloud");
    const [nextReviewers, nextFeedback, nextSessions] = await Promise.all([cloud.listReviewers(), cloud.listFeedback(), cloud.listSessions()]);
    setReviewers(nextReviewers);
    setFeedback(nextFeedback);
    setSessions(nextSessions);
  };

  useEffect(() => {
    if (!session.admin) return;
    void refresh().catch(() => setProblem("Could not load the pilot records. Check your connection and that you are an organiser."));
  }, [session.admin]);

  if (!session.admin) return <Page title="Pilot organiser"><Notice>This screen is only for the pilot organiser.</Notice></Page>;

  const add = async (event: FormEvent) => {
    event.preventDefault();
    const nextEmail = reviewerEmail(email);
    const startAs = employeeId.trim() ? employeeId.trim().toUpperCase() : null;
    if (!validReviewerEmail(nextEmail) || !validEmployeeId(startAs)) return setProblem("Enter a work email, and use a fake employee ID such as KM-00006 if you set one.");
    if (nextEmail === reviewerEmail(session.email ?? "")) return setProblem("You are already the organiser, so you don't need to add yourself. Enter the reviewer's email.");
    try {
      const cloud = await import("../pilot/cloud");
      await cloud.addReviewer({ email: nextEmail, name: name.trim(), role, status: "active", employeeId: startAs }, session.email ?? "");
      setEmail(""); setName(""); setEmployeeId(""); setRole("reviewer"); setProblem("");
      await refresh();
      toast(`${nextEmail} can review the fake-data pilot.`);
    } catch (error) {
      setProblem((error as { code?: string }).code === "permission-denied"
        ? `The database refused this change for ${session.email}. Sign out, then sign in with Google using the organiser's account and try again.`
        : "The reviewer was not saved. Check your connection and try again.");
    }
  };

  return (
    <Page title="Pilot organiser" intro="Reviewers sign in, try the fake factory, and send feedback. Employee and payroll records stay in the browser.">
      <div className="tabs" role="group" aria-label="Pilot organiser sections">{(["Feedback", "Reviewers", "Sessions"] as const).map((item) => <button key={item} aria-pressed={tab === item} onClick={() => setTab(item)}>{item}</button>)}</div>
      {problem && <Notice tone="alert">{problem}</Notice>}
      {tab === "Feedback" && <>
        <DataTable rows={feedback} keyOf={(row) => row.uid} empty="No feedback has been sent yet." columns={[
          { head: "Reviewer", cell: (row) => row.email, sort: (row) => row.email },
          { head: "Answered", cell: (row) => row.answered, num: true, sort: (row) => row.answered },
          { head: "Status", cell: (row) => <Badge tone={row.submitted ? "good" : "wait"}>{row.submitted ? "Sent" : "Draft"}</Badge> },
          { head: "Role tried", cell: (row) => row.demoRole || "—" },
          { head: "Updated", cell: (row) => row.updatedAt ? row.updatedAt.slice(0, 16).replace("T", " ") : "—" },
          { head: "Open", cell: (row) => <button className="quiet" onClick={() => setOpen(row)}>Read</button> },
        ]} />
        {open && <section>
          <h2>{open.email}</h2>
          {Object.values(QUESTIONS).map((set) => <div key={set.screen}><h3>{set.screen}</h3><ul className="plain">{set.items.map(([id, text]) => <li key={id}>{text}<small>{open.answers[id]?.trim() || "No answer"}</small></li>)}</ul></div>)}
          {open.answers.other && <p>{open.answers.other}</p>}
        </section>}
      </>}
      {tab === "Reviewers" && <>
        <section>
          <h2>Add a reviewer</h2>
          <p>Add their email here, then create the sign-in account in Firebase Authentication, or ask them to use Continue with Google if that email is a Google account. Public sign-up should stay off.</p>
          <form className="stack" onSubmit={(event) => { void add(event); }}>
            <Field label="Email"><input id="reviewer-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></Field>
            <Field label="Name" hint="Optional. Do not enter real employee records."><input id="reviewer-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} /></Field>
            <Field label="Pilot role"><select id="reviewer-role" value={role} onChange={(e) => setRole(e.target.value as Reviewer["role"])}><option value="reviewer">Reviewer</option><option value="admin">Organiser</option></select></Field>
            <Field label="Start as fake employee" hint="Leave empty so they can switch roles. Example: KM-00006"><input id="reviewer-employee" value={employeeId} onChange={(e) => setEmployeeId(e.target.value)} /></Field>
            <button>Add reviewer</button>
          </form>
        </section>
        <DataTable rows={reviewers} keyOf={(row) => row.email} empty="No reviewers yet." columns={[
          { head: "Email", cell: (row) => row.email, sort: (row) => row.email },
          { head: "Name", cell: (row) => row.name || "—" },
          { head: "Role", cell: (row) => row.role },
          { head: "Status", cell: (row) => <Badge tone={row.status === "active" ? "good" : "alert"}>{row.status}</Badge> },
          { head: "Starts as", cell: (row) => row.employeeId ?? "Any role" },
          { head: "Change", cell: (row) => row.email === session.email ? "You" : <span className="actions">
            <button className="quiet" onClick={() => { void import("../pilot/cloud").then((cloud) => cloud.saveReviewer({ ...row, status: row.status === "active" ? "disabled" : "active" }, session.email ?? "", row)).then(refresh).catch(() => setProblem("Could not change that reviewer.")); }}>{row.status === "active" ? "Disable" : "Restore"}</button>
            <ConfirmButton question={`Remove ${row.email} from the pilot?`} yes="Remove" className="quiet" onConfirm={() => { void import("../pilot/cloud").then((cloud) => cloud.removeReviewer(row.email)).then(refresh).catch(() => setProblem("Could not remove that reviewer.")); }}>Remove</ConfirmButton>
          </span> },
        ]} />
      </>}
      {tab === "Sessions" && <DataTable rows={sessions} keyOf={(row) => row.uid} empty="No reviewer sessions yet." columns={[
        { head: "Reviewer", cell: (row) => row.email, sort: (row) => row.email },
        { head: "Last screen", cell: (row) => row.lastRoute || "—" },
        { head: "Role tried", cell: (row) => row.demoRole || "—" },
        { head: "Last seen", cell: (row) => row.lastSeenAt ? row.lastSeenAt.slice(0, 16).replace("T", " ") : "—" },
      ]} />}
    </Page>
  );
}
