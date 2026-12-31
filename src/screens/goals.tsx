import { useState } from "react";
import { showDate } from "../data/dates";
import { DEPARTMENTS } from "../data/seed";
import type { Employee } from "../data/types";
import type { Rating } from "../performance/assessment";
import { GOAL_YEAR, MAX_GOALS, goalProblems, type GoalPlan, type PlannedGoal } from "../performance/goals";
import { RATINGS, type Review } from "../performance/score";
import { may } from "../state/permissions";
import { useStore } from "../state/store";
import { Badge, DataTable, Drawer, Field, Notice, count, useToast } from "../ui/kit";
import { useVisibleEmployees } from "./employees";

const tone = (plan?: GoalPlan) => (plan?.status === "Agreed" ? "good" : plan?.status === "Waiting for manager" ? "wait" : plan?.status === "Sent back" ? "alert" : "plain") as "good" | "wait" | "alert" | "plain";
const GoalList = ({ goals }: { goals: PlannedGoal[] }) => <ul className="plain">{goals.map((g) => <li key={g.id}><b>{g.title}</b> ({g.weight}%)<small>{g.measure}</small></li>)}</ul>;

/** The employee writes goals at the start of the year; the manager agrees or sends them back. */
export function MyGoals({ employee, review }: { employee: Employee; review?: Review }) {
  const { state, dispatch, org } = useStore();
  const toast = useToast();
  const plan = state.goalPlans[employee.id];
  const start = (): PlannedGoal[] => {
    if (plan) return plan.goals;
    const ideas = (review?.nextYearGoals ?? []).filter((g) => g.title.trim()).slice(0, MAX_GOALS).map((g, i) => ({ id: `goal-${i + 1}`, title: g.title, measure: g.intendedOutcome ?? "", weight: 0 }));
    while (ideas.length < 3) ideas.push({ id: `goal-${ideas.length + 1}`, title: "", measure: "", weight: 0 });
    return ideas.map((g, i) => ({ ...g, weight: Math.floor(100 / ideas.length) + (i < 100 % ideas.length ? 1 : 0) }));
  };
  const [goals, setGoals] = useState(start);
  const [tried, setTried] = useState(false);
  const problems = goalProblems(goals);
  const locked = plan?.status === "Waiting for manager" || plan?.status === "Agreed";
  const set = (index: number, part: Partial<PlannedGoal>) => setGoals(goals.map((g, i) => (i === index ? { ...g, ...part } : g)));
  const send = (submit: boolean) => { if (submit && problems.length) return setTried(true); dispatch({ type: "saveGoals", employeeId: employee.id, goals, submit }); setTried(false); toast(submit ? "Goals sent to your manager" : "Draft saved"); };
  return <section><header className="panel-head"><div><h2>My {GOAL_YEAR} goals</h2><p>Set three to five goals. {org.get(employee.managerId)?.name ?? "Your manager"} agrees them with you.</p></div><Badge tone={tone(plan)}>{plan?.status ?? "Not started"}</Badge></header>
    {plan?.note && <Notice tone={plan.status === "Sent back" ? "alert" : "plain"}><b>Your manager wrote:</b> {plan.note}</Notice>}
    {locked ? <GoalList goals={plan!.goals} /> : <>
      <div className="objective-list">{goals.map((g, i) => <fieldset className="objective-card" key={g.id}><legend>Goal {i + 1}</legend>
        <Field label="Goal"><input id={`goal-title-${i}`} value={g.title} onChange={(e) => set(i, { title: e.target.value })} /></Field>
        <Field label="How it will be measured"><input id={`goal-measure-${i}`} value={g.measure} onChange={(e) => set(i, { measure: e.target.value })} placeholder="A number, a date or a clear result" /></Field>
        <div className="actions"><Field label="Weight (%)"><input id={`goal-weight-${i}`} className="short-input" type="number" min="5" max="100" value={g.weight} onChange={(e) => set(i, { weight: Number(e.target.value) })} /></Field>{goals.length > 1 && <button type="button" className="quiet" onClick={() => setGoals(goals.filter((_, x) => x !== i))}>Remove</button>}</div></fieldset>)}</div>
      {tried && problems.length > 0 && <div className="assessment-error" role="alert"><ul>{problems.map((p) => <li key={p}>{p}</li>)}</ul></div>}
      <div className="actions"><button type="button" className="quiet" disabled={goals.length >= MAX_GOALS} onClick={() => setGoals([...goals, { id: `goal-${Date.now()}`, title: "", measure: "", weight: 0 }])}>Add a goal</button><span>Total weight: <b>{goals.reduce((n, g) => n + g.weight, 0)}%</b></span><button type="button" className="quiet" onClick={() => send(false)}>Save draft</button><button type="button" onClick={() => send(true)}>Send to manager</button></div></>}
  </section>;
}

export function GoalPlans() {
  const { state, dispatch } = useStore();
  const toast = useToast();
  const [open, setOpen] = useState<Employee | null>(null);
  const [note, setNote] = useState("");
  const people = useVisibleEmployees().filter((e) => e.status === "Active" && e.type !== "Casual");
  const n = (status: GoalPlan["status"]) => people.filter((e) => state.goalPlans[e.id]?.status === status).length;
  const order = (e: Employee) => ["Waiting for manager", "Sent back", "Draft", "Agreed"].indexOf(state.goalPlans[e.id]?.status ?? "") + 1 || 9;
  const plan = open && state.goalPlans[open.id];
  const mine = open?.managerId === state.user.employeeId && plan?.status === "Waiting for manager";
  const decide = (yes: boolean) => { dispatch({ type: "decideGoals", employeeId: open!.id, yes, note }); toast(yes ? "Goals agreed" : "Sent back"); setOpen(null); };
  return <section><h2>{GOAL_YEAR} goals</h2><p>Employees write their goals in My page, under Performance. Their line manager agrees them.</p>
    <dl className="facts"><div><dt>Agreed</dt><dd>{count(n("Agreed"))}</dd></div><div><dt>Waiting for a manager</dt><dd>{count(n("Waiting for manager"))}</dd></div><div><dt>Not sent yet</dt><dd>{count(people.length - n("Agreed") - n("Waiting for manager"))}</dd></div></dl>
    <DataTable rows={[...people].sort((a, b) => order(a) - order(b))} keyOf={(e) => e.id} empty="Nobody here sets yearly goals." columns={[
      { head: "Employee", cell: (e) => <a href={`#employee-${e.id}`}><b>{e.name}</b><small>{e.role}, {e.site}</small></a> }, { head: "Goals", num: true, cell: (e) => { const p = state.goalPlans[e.id]; return p && p.status !== "Draft" ? p.goals.length : 0; } },
      { head: "Status", cell: (e) => <Badge tone={tone(state.goalPlans[e.id])}>{state.goalPlans[e.id]?.status ?? "Not started"}</Badge> },
      { head: "", cell: (e) => { const p = state.goalPlans[e.id]; return p && p.status !== "Draft" && <button className="quiet" onClick={() => { setOpen(e); setNote(""); }}>{e.managerId === state.user.employeeId && p.status === "Waiting for manager" ? "Decide" : "Open"}</button>; } },
    ]} />
    {open && plan && <Drawer title={`${GOAL_YEAR} goals: ${open.name}`} onClose={() => setOpen(null)}><Badge tone={tone(plan)}>{plan.status}</Badge><GoalList goals={plan.goals} />{plan.note && <Notice>{plan.note}</Notice>}
      {mine && <><Field label="Note to the employee" hint="Needed when you send goals back"><textarea id="goal-note" rows={3} value={note} onChange={(e) => setNote(e.target.value)} /></Field><div className="actions"><button className="quiet" disabled={!note.trim()} onClick={() => decide(false)}>Send back</button><button onClick={() => decide(true)}>Agree goals</button></div></>}</Drawer>}
  </section>;
}

/** Compares ratings between departments, so that one strict or generous manager doesn't decide pay. */
export function Calibration({ reviews }: { reviews: Review[] }) {
  const { state, dispatch, employeeById } = useStore();
  const toast = useToast();
  const [department, setDepartment] = useState("");
  const [open, setOpen] = useState<Review | null>(null);
  const [rating, setRating] = useState<Rating>(3);
  const [reason, setReason] = useState("");
  const done = reviews.filter((r) => r.stage === "Done" && r.rating);
  const inDepartment = (d: string) => done.filter((r) => employeeById.get(r.employeeId)!.department === d);
  const average = (list: Review[]) => (list.length ? list.reduce((n, r) => n + r.rating!, 0) / list.length : 0);
  const all = average(done);
  const groups = DEPARTMENTS.map((d) => ({ d, list: inDepartment(d) })).filter((g) => g.list.length);
  const may_ = may(state, "Run the yearly review") && !state.cycle.closed;
  return <section><h2>Calibration</h2><p>Compare departments before closing the review. The company average is <b>{all.toFixed(2)}</b>. A difference is a reason to look closer, not proof that a rating is wrong.</p>
    <DataTable rows={groups} keyOf={(g) => g.d} empty="No finished reviews yet." columns={[
      { head: "Department", cell: (g) => <button className="link" onClick={() => setDepartment(g.d)}><b>{g.d}</b></button> }, { head: "Rated", num: true, sort: (g) => g.list.length, cell: (g) => count(g.list.length) },
      { head: "Average", num: true, sort: (g) => average(g.list), cell: (g) => <>{average(g.list).toFixed(2)}{g.list.length >= 5 && Math.abs(average(g.list) - all) >= 0.3 && <small><span className="miss">{average(g.list) > all ? "Higher" : "Lower"} than average</span></small>}</> },
      ...([5, 4, 3, 2, 1] as const).map((n) => ({ head: `Rated ${n}`, num: true, cell: (g: (typeof groups)[number]) => `${Math.round((g.list.filter((r) => r.rating === n).length / g.list.length) * 100)}%` })),
    ]} />
    <div className="filters"><Field label="Department"><select id="calibration-department" value={department} onChange={(e) => setDepartment(e.target.value)}><option value="">All departments</option>{groups.map((g) => <option key={g.d}>{g.d}</option>)}</select></Field></div>
    <DataTable key={department} rows={department ? inDepartment(department) : done} keyOf={(r) => r.employeeId} empty="No finished reviews." columns={[
      { head: "Employee", sort: (r) => employeeById.get(r.employeeId)!.name, cell: (r) => { const e = employeeById.get(r.employeeId)!; return <><b>{e.name}</b><small>{e.role}, {e.site}</small></>; } },
      { head: "Rating", sort: (r) => r.rating!, cell: (r) => <>{r.rating}, {RATINGS[r.rating!].toLowerCase()}{r.calibration && <small>Was {r.calibration.from}. {r.calibration.reason} ({r.calibration.by}, {showDate(r.calibration.on)})</small>}</> },
      ...(may_ ? [{ head: "", cell: (r: Review) => r.employeeId !== state.user.employeeId && <button className="quiet" onClick={() => { setOpen(r); setRating(r.rating as Rating); setReason(""); }}>Adjust</button> }] : []),
    ]} />
    {open && <Drawer title={`Adjust rating: ${employeeById.get(open.employeeId)!.name}`} onClose={() => setOpen(null)}><form onSubmit={(e) => { e.preventDefault(); dispatch({ type: "calibrate", employeeId: open.employeeId, rating, reason }); toast("Rating adjusted"); setOpen(null); }}>
      <p>The manager's rating is kept on record. {open.signOff && "The employee has already signed, so they will be asked to sign again."}</p><Field label="Rating"><select id="calibrated-rating" value={rating} onChange={(e) => setRating(Number(e.target.value) as Rating)}>{[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n}, {RATINGS[n]}</option>)}</select></Field>
      <Field label="Reason" hint="The employee can see this"><textarea id="calibration-reason" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} required /></Field><button disabled={rating === open.rating || !reason.trim()}>Save rating</button></form></Drawer>}
  </section>;
}

export function SignReview({ review }: { review: Review }) {
  const { dispatch } = useStore();
  const [agree, setAgree] = useState(true);
  const [comment, setComment] = useState("");
  if (review.stage !== "Done" || !review.rating) return null;
  return <section><h2>My result</h2><p><b>{review.rating}, {RATINGS[review.rating].toLowerCase()}</b>{review.managerComment && <><br />{review.managerComment}</>}</p>
    {review.calibration && <Notice>HR changed this rating from {review.calibration.from}. Reason: {review.calibration.reason}</Notice>}
    {review.signOff ? <Notice><b>Signed {showDate(review.signOff.on)}: {review.signOff.agree ? "you agree" : "you don't agree"}.</b> {review.signOff.comment}</Notice> : <form onSubmit={(e) => { e.preventDefault(); dispatch({ type: "signReview", employeeId: review.employeeId, agree, comment }); }}>
      <fieldset><legend>Signing means you have read the review.</legend><div className="ticks"><label className="tick"><input id="sign-agree" type="radio" name="sign" checked={agree} onChange={() => setAgree(true)} /> I agree</label><label className="tick"><input id="sign-disagree" type="radio" name="sign" checked={!agree} onChange={() => setAgree(false)} /> I don't agree</label></div></fieldset>
      <Field label={agree ? "Comment (optional)" : "What don't you agree with?"}><textarea id="sign-comment" rows={3} value={comment} onChange={(e) => setComment(e.target.value)} required={!agree} /></Field><button>Sign review</button></form>}
  </section>;
}
