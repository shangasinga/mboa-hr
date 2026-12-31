import { useState, type FormEvent } from "react";
import { showDate } from "../data/dates";
import { visibleLetters } from "../state/access";
import { useStore } from "../state/store";
import { Drawer, Field, Notice, Page, plural, useToast } from "../ui/kit";
import { LeaveCards, LeaveForm, LeaveHistory, ReporteeLeave } from "./leave";
import { Payslips } from "./payslips";
import { Facts, JobDetails, Letters, PayBreakdown, Timeline, lettersFor } from "./person";
import { ReviewDrawer } from "./performance";
import { MyGoals, SignReview } from "./goals";
import { MyShifts } from "./shifts";

/** What every employee sees about themselves. Managers also decide their reportees' leave here. */
export function Me() {
  const { state, dispatch, employeeById, org } = useStore();
  const toast = useToast();
  const [tab, setTab] = useState("Job");
  const [open, setOpen] = useState<"leave" | "review" | "edit" | null>(null);
  const w = employeeById.get(state.user.employeeId)!;
  const review = w.type === "Casual" || !state.settings.modules.performance ? undefined : state.reviews.find((r) => r.employeeId === w.id);
  const performance = w.type !== "Casual" && state.settings.modules.performance;
  const asked = state.settings.modules.shifts ? state.swaps.filter((s) => s.withEmployeeId === w.id && s.status === "Waiting for colleague").length : 0;
  const toRespond = state.letters.filter((l) => l.employeeId === w.id && l.kind === "Warning" && !l.response).length;
  const team = org.reports(w.id);
  const fresh = visibleLetters(state, lettersFor(state, w), w.id).filter((l) => l.kind !== "Employment" && !state.opened[l.id]).length;
  const tabs = ["Job", "Personal", "Salary", "Payslips", "Leave", "Letters", ...(state.settings.modules.shifts ? ["Shifts"] : []), ...(performance ? ["Performance"] : []), "History"];
  const save = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    dispatch({ type: "editEmployee", id: w.id, what: "updated their own contact details", change: { phone: f.phone.trim(), nextOfKin: { name: f.kin.trim(), phone: f.kinphone.trim() } } });
    setOpen(null);
    toast("Your details are saved");
  };
  return (
    <Page title={`Hello, ${w.name.split(" ")[0]}`} intro={`${w.role}, ${w.department}, ${w.site}`} actions={<button onClick={() => setOpen("leave")}>Request leave</button>}>
      {fresh > 0 && tab !== "Letters" && <Notice tone="alert"><b>You have {plural(fresh, "new letter")}.</b> <button className="link" onClick={() => setTab("Letters")}>Read {fresh === 1 ? "it" : "them"}</button></Notice>}
      {review?.stage === "Self-review" && !state.cycle.closed && <Notice tone="alert"><b>Your FY2025–26 self-review is due {showDate(state.cycle.selfReviewBy)}.</b> <button className="link" onClick={() => setOpen("review")}>Write it now</button></Notice>}
      {asked > 0 && tab !== "Shifts" && <Notice tone="alert"><b>{plural(asked, "colleague")} asked to swap a shift with you.</b> <button className="link" onClick={() => setTab("Shifts")}>Answer</button></Notice>}
      {review?.stage === "Done" && !review.signOff && tab !== "Performance" && <Notice tone="alert"><b>Your review is finished.</b> <button className="link" onClick={() => setTab("Performance")}>Read and sign it</button></Notice>}
      {toRespond > 0 && tab !== "Letters" && <Notice>You can respond in writing to a warning letter. <button className="link" onClick={() => setTab("Letters")}>Open letters</button></Notice>}
      <div className="tabs" role="group" aria-label="My record">{tabs.map((t) => <button key={t} aria-pressed={tab === t} onClick={() => setTab(t)}>{t}{t === "Letters" && fresh > 0 && ` (${fresh})`}</button>)}</div>
      {tab === "Job" && <JobDetails employee={w} />}
      {tab === "Personal" && <div className="split"><section><h2>Personal details</h2><Facts rows={[["Phone", w.phone], ["Next of kin", w.nextOfKin.name ? `${w.nextOfKin.name}, ${w.nextOfKin.phone}` : "Missing"], ["Date of birth", showDate(w.birthDate)], ["Nationality", w.nationality], ["Town of origin", w.townOfOrigin || "Missing"], ["Lives in", `${w.residenceState} State`]]} /><button className="quiet" onClick={() => setOpen("edit")}>Change phone or next of kin</button><p>Ask HR to change anything else.</p></section></div>}
      {tab === "Salary" && <><Notice>This is a normal full-month projection, not an actual payslip. Use the Payslips tab for captured payroll records.</Notice><PayBreakdown employee={w} /></>}
      {tab === "Payslips" && <Payslips embedded id={w.id} />}
      {tab === "Leave" && <><LeaveCards employee={w} /><section><h2>My leave history</h2><LeaveHistory own employee={w} /></section>{team.length > 0 && <ReporteeLeave managerId={w.id} />}</>}
      {tab === "Letters" && <Letters own employee={w} />}
      {tab === "Shifts" && <MyShifts employee={w} />}
      {tab === "Performance" && performance && <MyGoals employee={w} review={review} />}
      {tab === "Performance" && review && <SignReview review={review} />}
      {tab === "Performance" && review && <section><h2>My FY2025–26 review</h2><p>{review.stage === "Done" ? "Finished." : review.stage === "Manager review" ? `With ${org.get(w.managerId)?.name}.` : "Waiting for your self-review."}</p><button onClick={() => setOpen("review")}>Open my review</button></section>}
      {tab === "History" && <section><h2>My career history</h2><Timeline own employee={w} /></section>}
      {open === "leave" && <LeaveForm employee={w} onClose={() => setOpen(null)} />}
      {open === "review" && review && <ReviewDrawer self review={review} onClose={() => setOpen(null)} />}
      {open === "edit" && <Drawer title="My contact details" onClose={() => setOpen(null)}><form onSubmit={save}><Field label="Phone"><input id="my-phone" name="phone" type="tel" defaultValue={w.phone} required /></Field><Field label="Next of kin"><input id="my-kin" name="kin" defaultValue={w.nextOfKin.name} required /></Field><Field label="Next of kin's phone"><input id="my-kinphone" name="kinphone" type="tel" defaultValue={w.nextOfKin.phone} required /></Field><button>Save changes</button></form></Drawer>}
    </Page>
  );
}
