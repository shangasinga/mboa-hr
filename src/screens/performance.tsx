import { lazy, Suspense, useMemo, useState } from "react";
import { showDate } from "../data/dates";
import { SITES } from "../data/seed";
import { RATINGS, type Review } from "../performance/score";
import { may } from "../state/permissions";
import { useStore } from "../state/store";
import { Badge, ConfirmButton, DataTable, Drawer, Field, Page, count, useToast } from "../ui/kit";
import { useVisibleEmployees } from "./employees";
import { Calibration, GoalPlans } from "./goals";

const AssessmentForm = lazy(() => import("../performance/review-form").then((module) => ({ default: module.AssessmentForm })));

export function Performance() {
  const { state, dispatch, employeeById } = useStore();
  const toast = useToast();
  const employees = useVisibleEmployees();
  const visible = useMemo(() => new Set(employees.map((w) => w.id)), [employees]);
  const [show, setShow] = useState("");
  const [view, setView] = useState<"Reviews" | "Goals" | "Calibration">("Reviews");
  const views = ["Reviews", "Goals", ...(may(state, "Run the yearly review") ? ["Calibration"] : [])] as (typeof view)[];
  const [open, setOpen] = useState<Review | null>(null);
  const [dates, setDates] = useState(false);
  const all = state.reviews.filter((r) => visible.has(r.employeeId));
  const done = all.filter((r) => r.stage === "Done");
  const rows = all.filter((r) => !show || r.stage === show);
  const mine = (r: Review) => r.stage === "Manager review" && employeeById.get(r.employeeId)!.managerId === state.user.employeeId && !state.cycle.closed;
  const run = may(state, "Run the yearly review") && !state.cycle.closed;
  const most = Math.max(1, ...[1, 2, 3, 4, 5].map((n) => done.filter((r) => r.rating === n).length));
  return (
    <Page title="Yearly performance" intro={state.cycle.closed ? `The ${state.cycle.year} review is closed. Ratings can be used in the yearly pay review.` : `${state.cycle.year} review. Self-reviews are due ${showDate(state.cycle.selfReviewBy)}, manager reviews ${showDate(state.cycle.managerBy)}.`}
      actions={run && <><button className="quiet" onClick={() => setDates(true)}>Change dates</button><ConfirmButton question={`${done.length === all.length ? "" : `${count(all.length - done.length)} reviews are unfinished and will have no rating. `}Nobody can write a review after closing, and it can't be reopened.`} yes="Close the review" onConfirm={() => { dispatch({ type: "closeCycle" }); toast(`${state.cycle.year} review closed`); }}>Close the review</ConfirmButton></>}>
      <div className="tabs" role="group" aria-label="Performance sections">{views.map((v) => <button key={v} aria-pressed={view === v} onClick={() => setView(v)}>{v}</button>)}</div>
      {view === "Goals" && <GoalPlans />}
      {view === "Calibration" && <Calibration reviews={all} />}
      {view === "Reviews" && <><div className="split">
        <section><h2>{Math.round((done.length / Math.max(1, all.length)) * 100)}% finished</h2>
          <ul className="bars">{SITES.filter((s) => all.some((r) => employeeById.get(r.employeeId)!.site === s.name)).map((s) => { const here = all.filter((r) => employeeById.get(r.employeeId)!.site === s.name), ok = here.filter((r) => r.stage === "Done").length; return <li key={s.name}><span>{s.name}</span><span className="track"><i style={{ width: `${(ok / Math.max(1, here.length)) * 100}%` }} /></span><b>{ok} of {here.length}</b></li>; })}</ul>
          <p>Included: fixed-term and permanent staff who started before July. Casual staff have no yearly review.</p></section>
        <section><h2>Ratings so far</h2><ul className="bars">{[5, 4, 3, 2, 1].map((n) => { const k = done.filter((r) => r.rating === n).length; return <li key={n}><span>{RATINGS[n]}</span><i style={{ width: `${(k / most) * 100}%` }} /><b>{count(k)}</b></li>; })}</ul></section>
      </div>
      <div className="tabs" role="group" aria-label="Show reviews">{["", "Self-review", "Manager review", "Done"].map((s) => <button key={s} aria-pressed={show === s} onClick={() => setShow(s)}>{s || "All"} ({count(all.filter((r) => !s || r.stage === s).length)})</button>)}</div>
      <DataTable key={show} rows={rows} keyOf={(r) => r.employeeId} empty="No reviews here." columns={[
        { head: "Employee", cell: (r) => { const w = employeeById.get(r.employeeId)!; return <a href={`#employee-${w.id}`}><b>{w.name}</b><small>{w.role}, {w.site}</small></a>; } },
        { head: "Stage", cell: (r) => <Badge tone={r.stage === "Done" ? "good" : "wait"}>{r.stage}</Badge> },
        { head: "Rating", cell: (r) => (r.rating ? `${r.rating}, ${RATINGS[r.rating].toLowerCase()}` : "Not rated") },
        { head: "Signed", cell: (r) => (r.signOff ? <Badge tone={r.signOff.agree ? "good" : "alert"}>{r.signOff.agree ? "Agreed" : "Disagreed"}</Badge> : r.stage === "Done" ? "Not yet" : "") },
        { head: "", cell: (r) => <button className={mine(r) ? "" : "quiet"} onClick={() => setOpen(r)}>{mine(r) ? "Write review" : "Open"}</button> },
      ]} /></>}
      {open && <ReviewDrawer review={open} onClose={() => setOpen(null)} />}
      {dates && <Drawer title="Review dates" onClose={() => setDates(false)}><form onSubmit={(e) => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>; if (f.manager <= f.self) return toast("Manager reviews must be due after self-reviews."); dispatch({ type: "saveCycle", selfReviewBy: f.self, managerBy: f.manager }); setDates(false); toast("Dates saved"); }}>
        <Field label="Self-reviews due"><input id="cycle-self" name="self" type="date" defaultValue={state.cycle.selfReviewBy} required /></Field><Field label="Manager reviews due"><input id="cycle-manager" name="manager" type="date" defaultValue={state.cycle.managerBy} required /></Field><button>Save dates</button></form></Drawer>}
    </Page>
  );
}

export function ReviewDrawer({ review, onClose, self }: { review: Review; onClose: () => void; self?: boolean }) {
  const { employeeById } = useStore();
  const employee = employeeById.get(review.employeeId)!;
  return <Drawer title={`${self ? "My" : employee.name} annual performance assessment`} onClose={onClose}><Suspense fallback={<p role="status">Loading the assessment…</p>}><AssessmentForm review={review} self={self} onClose={onClose} /></Suspense></Drawer>;
}

