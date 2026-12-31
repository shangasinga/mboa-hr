import { useEffect, useMemo, useState, type ReactNode } from "react";
import { showDate } from "../data/dates";
import { useStore } from "../state/store";
import { Field, Notice } from "../ui/kit";
import type { Review } from "./score";
import { RATINGS } from "./score";
import { validateManagerAssessment, validateSelfAssessment, type CompetencyId, type NextYearGoal, type ObjectiveResponse, type Rating } from "./assessment";
import { clearDraft, loadDraft, saveDraft } from "./draft";

const SECTIONS = [
  ["objectives", "Major responsibilities"],
  ["competencies", "Core competencies"],
  ["nextYear", "Coming-year goals"],
  ["overall", "Overall assessment"],
] as const;
type Section = (typeof SECTIONS)[number][0];
const cycleLabel = (year: number) => `FY${year - 1}–${String(year).slice(-2)}`;

const COMPETENCIES: { id: CompetencyId; name: string }[] = [
  { id: "own-excel", name: "Own and excel" },
  { id: "customers", name: "Place customers first" },
  { id: "partnerships", name: "Build strong partnerships" },
  { id: "thinking", name: "Think critically and creatively" },
  { id: "growth", name: "Prioritize continuous growth" },
];

const RATING_DETAILS: { rating: Rating; summary: string[] }[] = [
  { rating: 5, summary: ["Consistently delivers exceptional quality, often significantly beyond expectations.", "Sets a standard of excellence and proactively improves the team or company with substantial autonomy."] },
  { rating: 4, summary: ["Consistently performs above target or delivers stronger outcomes than described in goals.", "Takes on additional work and solves challenges beyond normal expectations with minimal oversight."] },
  { rating: 3, summary: ["Reliably performs assigned responsibilities and completes critical work thoroughly and on time.", "Is regarded as dependable and may also undertake stretch responsibilities."] },
  { rating: 2, summary: ["Meets some, but not all, role requirements.", "Work frequently needs revision or assistance and falls below the expected quality or pace."] },
  { rating: 1, summary: ["Consistently falls short of expectations, job requirements and goals.", "Misses deadlines, submits incomplete work and makes little contribution to organisational goals."] },
];

const selfValidation = validateSelfAssessment;
const managerValidation = validateManagerAssessment;

function TextArea({ id, label, value, edit, onChange, rows = 5 }: { id: string; label: string; value: string; edit: boolean; onChange: (value: string) => void; rows?: number }) {
  const [expanded, setExpanded] = useState(false);
  if (edit) return <Field label={label}><textarea id={id} value={value} rows={rows} onChange={(event) => onChange(event.target.value)} /></Field>;
  return <div className="assessment-text"><b>{label}</b><p id={`${id}-text`} className={expanded ? "" : "text-clamp"}>{value || "Not provided"}</p>{value.length > 280 && <button type="button" className="link" aria-expanded={expanded} aria-controls={`${id}-text`} onClick={() => setExpanded(!expanded)}>{expanded ? "Read less" : "Read more"}</button>}</div>;
}

function RatingSelect({ id, label, value, edit, onChange }: { id: string; label: string; value?: Rating; edit: boolean; onChange: (value: Rating) => void }) {
  if (!edit) return <p className="rating-readout"><b>{label}</b><span>{value ? RATINGS[value] : "Not rated"}</span></p>;
  return <Field label={label}><select id={id} value={value ?? ""} onChange={(event) => onChange(Number(event.target.value) as Rating)}><option value="" disabled>Select rating</option>{([5, 4, 3, 2, 1] as Rating[]).map((rating) => <option key={rating} value={rating}>{RATINGS[rating]}</option>)}</select></Field>;
}

function SectionButton({ active, children, onClick }: { active: boolean; children: ReactNode; onClick: () => void }) {
  return <button type="button" className={active ? "assessment-nav-active" : ""} aria-pressed={active} onClick={onClick}>{children}</button>;
}

export function AssessmentForm({ review, self, onClose }: { review: Review; self?: boolean; onClose: () => void }) {
  const { state, dispatch, employeeById } = useStore();
  const employee = employeeById.get(review.employeeId)!;
  const editableSelf = Boolean(self && review.stage === "Self-review" && !state.cycle.closed && state.user.employeeId === review.employeeId);
  const editableManager = Boolean(!self && review.stage === "Manager review" && !state.cycle.closed && employee.managerId === state.user.employeeId);
  const [draft, setDraft] = useState<Review>(() => editableSelf ? loadDraft(review.employeeId, review.cycleYear) ?? review : review);
  const [section, setSection] = useState<Section>("objectives");
  const [saveState, setSaveState] = useState<"Saved" | "Saving" | "Save failed">("Saved");
  const [errors, setErrors] = useState<string[]>([]);
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    if (!editableSelf) return;
    setSaveState("Saving");
    const timer = setTimeout(() => setSaveState(saveDraft(draft.employeeId, draft.cycleYear, draft) ? "Saved" : "Save failed"), 450);
    return () => clearTimeout(timer);
  }, [draft, editableSelf]);

  const completedObjectives = draft.objectives.filter((objective) => objective.goal.trim() && objective.achievement.trim() && objective.selfRating).length;
  const completedCompetencies = draft.competencies.filter((item) => item.selfRating && item.examples.trim()).length;
  const update = (next: Partial<Review>) => setDraft((current) => ({ ...current, ...next }));
  const updateObjective = (index: number, next: Partial<ObjectiveResponse>) => update({ objectives: draft.objectives.map((objective, position) => position === index ? { ...objective, ...next } : objective) });
  const updateCompetency = (id: CompetencyId, next: Partial<(typeof draft.competencies)[number]>) => update({ competencies: draft.competencies.map((item) => item.competency === id ? { ...item, ...next } : item) });
  const updateNextYear = (index: number, next: Partial<NextYearGoal>) => update({ nextYearGoals: draft.nextYearGoals.map((goal, position) => position === index ? { ...goal, ...next } : goal) });

  const submit = () => {
    const problems = editableSelf ? selfValidation(draft) : managerValidation(draft);
    setErrors(problems);
    if (problems.length) return;
    setConfirming(true);
  };
  const confirm = () => {
    if (editableSelf) {
      dispatch({ type: "submitSelfAssessment", review: draft });
      clearDraft(draft.employeeId, draft.cycleYear);
    } else if (editableManager) dispatch({ type: "submitManagerAssessment", review: draft });
    setConfirming(false);
    onClose();
  };
  const completion = useMemo(() => `${completedObjectives} of 10 objectives · ${completedCompetencies} of 5 competencies · ${draft.nextYearGoals.filter((goal) => goal.title.trim() && goal.description.trim()).length} coming-year goal areas`, [completedObjectives, completedCompetencies, draft.nextYearGoals]);

  if (!self && review.stage === "Self-review") return <Notice>{employee.name} has not submitted the self-review yet. Its contents remain private to the employee.</Notice>;

  return (
    <div className="assessment">
      <header className="assessment-header">
        <div><p className="eyebrow">Annual performance assessment</p><h2>{cycleLabel(review.cycleYear)}</h2><p>{employee.name} · {employee.role} · {employee.department}</p></div>
        <div className="assessment-status"><span className={`badge ${review.stage === "Done" ? "good" : "wait"}`}>{review.stage}</span>{review.selfSubmittedAt && <small>Self-review submitted {showDate(review.selfSubmittedAt.slice(0, 10))}</small>}{review.managerSubmittedAt && <small>Manager review submitted {showDate(review.managerSubmittedAt.slice(0, 10))}</small>}</div>
      </header>
      {editableSelf && <Notice>Welcome to {cycleLabel(review.cycleYear)} Self Review. Your responses are saved automatically as you go, so you can leave and return within this browser session. At this stage, only you can access your responses.</Notice>}
      {review.stage !== "Self-review" && <Notice>This assessment was submitted by the employee. Employee-authored responses are read-only. {editableManager ? "Add your manager assessment below." : "No fields can be edited by your role."}</Notice>}
      {editableSelf && <p className={`save-state ${saveState === "Save failed" ? "save-failed" : ""}`} role="status">{saveState === "Saving" ? "Saving draft…" : saveState === "Saved" ? "Draft saved in this browser session" : "Draft could not be saved. Your entries remain on screen."}</p>}
      <nav className="assessment-nav" aria-label="Assessment sections">{SECTIONS.map(([id, name]) => <SectionButton key={id} active={section === id} onClick={() => setSection(id)}>{name}</SectionButton>)}</nav>
      <p className="assessment-progress" aria-live="polite">{completion}</p>
      <details className="rating-guide"><summary>How the performance ratings work</summary><div>{RATING_DETAILS.map(({ rating, summary }) => <section key={rating}><h3>{RATINGS[rating]}</h3><ul>{summary.map((item) => <li key={item}>{item}</li>)}</ul></section>)}</div></details>

      {section === "objectives" && <section className="assessment-section"><header><h2>Section 1 – Major Areas of Responsibilities</h2><p>Record goals and achievements for the financial year ending March 2026. Add up to 10 key goals; unused slots can remain empty.</p></header>
        <div className="objective-list">{draft.objectives.map((objective, index) => <fieldset className="objective-card" key={objective.id}><legend>Objective {index + 1}</legend>
          <TextArea id={`goal-${objective.id}`} label="Goal" value={objective.goal} edit={editableSelf} onChange={(goal) => updateObjective(index, { goal })} />
          <TextArea id={`achievement-${objective.id}`} label="Achievement" value={objective.achievement} edit={editableSelf} onChange={(achievement) => updateObjective(index, { achievement })} rows={7} />
          <div className="assessment-ratings"><RatingSelect id={`self-rating-${objective.id}`} label="Self-rating" value={objective.selfRating} edit={editableSelf} onChange={(selfRating) => updateObjective(index, { selfRating })} />{(editableManager || review.managerSubmittedAt) && <RatingSelect id={`manager-rating-${objective.id}`} label="Manager rating" value={objective.managerRating} edit={editableManager} onChange={(managerRating) => updateObjective(index, { managerRating })} />}</div>
          {editableManager && <Field label="Manager comment"><textarea id={`manager-comment-${objective.id}`} value={objective.managerComment ?? ""} onChange={(event) => updateObjective(index, { managerComment: event.target.value })} /></Field>}
          {editableSelf && draft.objectives.length > 1 && <button type="button" className="quiet" onClick={() => update({ objectives: draft.objectives.filter((_, position) => position !== index) })}>Remove objective {index + 1}</button>}
        </fieldset>)}</div>
        {editableSelf && <button type="button" className="quiet" disabled={draft.objectives.length >= 10} onClick={() => update({ objectives: [...draft.objectives, { id: `objective-${Date.now()}`, goal: "", achievement: "" }] })}>Add objective {draft.objectives.length + 1}</button>}
      </section>}

      {section === "competencies" && <section className="assessment-section"><header><h2>Section 2 – Core Competencies</h2><p>Assess yourself against each competency and describe relevant examples or incidents.</p></header>
        <div className="objective-list">{COMPETENCIES.map((definition) => {
          const response = draft.competencies.find((item) => item.competency === definition.id);
          return <fieldset className="objective-card" key={definition.id}><legend>{definition.name}</legend><TextArea id={`competency-${definition.id}`} label="Examples" value={response?.examples ?? ""} edit={editableSelf} onChange={(examples) => updateCompetency(definition.id, { examples })} rows={6} />
            <div className="assessment-ratings"><RatingSelect id={`competency-rating-${definition.id}`} label="Self-rating" value={response?.selfRating} edit={editableSelf} onChange={(selfRating) => updateCompetency(definition.id, { selfRating })} />{(editableManager || review.managerSubmittedAt) && <RatingSelect id={`competency-manager-${definition.id}`} label="Manager rating" value={response?.managerRating} edit={editableManager} onChange={(managerRating) => updateCompetency(definition.id, { managerRating })} />}</div>
            {editableManager && <Field label="Manager comment"><textarea id={`competency-comment-${definition.id}`} value={response?.managerComment ?? ""} onChange={(event) => updateCompetency(definition.id, { managerComment: event.target.value })} /></Field>}
          </fieldset>;
        })}</div>
      </section>}

      {section === "nextYear" && <section className="assessment-section"><header><h2>Section 3 – Preliminary goals for the coming year</h2><p>Share a broad overview of your goals for FY2027. You will discuss these with your manager and agree on three to four key focus areas together.</p></header>
        <div className="objective-list">{draft.nextYearGoals.map((goal, index) => <fieldset className="objective-card" key={goal.id}><legend>Focus area {index + 1}</legend>
          {editableSelf ? <Field label="Goal title"><input id={`next-title-${goal.id}`} value={goal.title} onChange={(event) => updateNextYear(index, { title: event.target.value })} /></Field> : <h3>{goal.title || "Not provided"}</h3>}
          <TextArea id={`next-description-${goal.id}`} label="Description" value={goal.description} edit={editableSelf} onChange={(description) => updateNextYear(index, { description })} />
          <TextArea id={`next-outcome-${goal.id}`} label="Intended outcome or measure (optional)" value={goal.intendedOutcome ?? ""} edit={editableSelf} onChange={(intendedOutcome) => updateNextYear(index, { intendedOutcome })} rows={3} />
          {editableSelf && draft.nextYearGoals.length > 1 && <button type="button" className="quiet" onClick={() => update({ nextYearGoals: draft.nextYearGoals.filter((_, position) => position !== index) })}>Remove focus area {index + 1}</button>}
        </fieldset>)}</div>
        {editableSelf && <button type="button" className="quiet" disabled={draft.nextYearGoals.length >= 4} onClick={() => update({ nextYearGoals: [...draft.nextYearGoals, { id: `next-${Date.now()}`, title: "", description: "" }] })}>Add focus area {draft.nextYearGoals.length + 1}</button>}
      </section>}

      {section === "overall" && <section className="assessment-section"><header><h2>Overall assessment</h2><p>Rate overall performance for the year and review the completion summary before submitting.</p></header>
        <div className="assessment-ratings"><RatingSelect id="overall-self-rating" label="Overall self-rating" value={draft.overallSelfRating} edit={editableSelf} onChange={(overallSelfRating) => update({ overallSelfRating })} />{(editableManager || review.managerSubmittedAt) && <RatingSelect id="overall-manager-rating" label="Overall manager rating" value={draft.overallManagerRating} edit={editableManager} onChange={(overallManagerRating) => update({ overallManagerRating })} />}</div>
        {editableSelf && <Field label="Overall comments (optional)"><textarea id="overall-self-comment" value={draft.selfComment ?? ""} rows={5} onChange={(event) => update({ selfComment: event.target.value })} /></Field>}
        {editableManager && <Field label="Overall manager comment"><textarea id="overall-manager-comment" value={draft.managerComment ?? ""} rows={5} onChange={(event) => update({ managerComment: event.target.value })} /></Field>}
        {!editableManager && draft.managerComment && <div className="assessment-text"><b>Overall manager comment</b><p>{draft.managerComment}</p></div>}
        <div className="completion-card"><h3>Completion summary</h3><p>{completion}</p><p>{draft.overallSelfRating ? `Overall self-rating: ${RATINGS[draft.overallSelfRating]}` : "Overall self-rating is required."}</p></div>
      </section>}

      {errors.length > 0 && <div className="assessment-error" role="alert"><b>Before this assessment can be submitted:</b><ul>{errors.map((error) => <li key={error}>{error}</li>)}</ul></div>}
      {(editableSelf || editableManager) && <footer className="submission-bar"><div><b>{editableSelf ? "Ready to submit your self-review?" : "Ready to finalise the manager review?"}</b><p>{editableSelf ? "You will be able to view, but not edit, your responses after submission." : "Employee-authored responses remain unchanged."}</p></div><button type="button" onClick={submit}>{editableSelf ? "Submit self-review" : "Finalise manager review"}</button></footer>}
      {confirming && <div className="confirm-dialog" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title"><div><h3 id="confirm-title">Confirm submission</h3><p>{editableSelf ? "Your responses will be sent to your manager and cannot be edited afterward." : "This completes the annual assessment and its compensation rating."}</p><div className="actions"><button type="button" className="quiet" onClick={() => setConfirming(false)}>Go back</button><button type="button" onClick={confirm}>Confirm submission</button></div></div></div>}
    </div>
  );
}
