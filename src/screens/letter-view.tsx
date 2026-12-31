import { useState } from "react";
import { letterDocument, warningState, type Letter } from "../core/letters";
import { showDate } from "../data/dates";
import { useStore } from "../state/store";
import { canPrint, copyText } from "../ui/files";
import { downloadLetter } from "../ui/letter-pdf";
import { Badge, Drawer, Field, Notice } from "../ui/kit";

export function WarningBadge({ letter }: { letter: Letter }) {
  const now = warningState(letter);
  return now ? <Badge tone={now === "Active" ? "alert" : "plain"}>{now === "Active" ? `Active until ${showDate(letter.expires)}` : `Expired ${showDate(letter.expires)}`}</Badge> : null;
}

/** A letter as the reader receives it: company heading, recipient, body and signature. */
export function LetterView({ letter: given, onClose }: { letter: Letter; onClose: () => void }) {
  const { state, dispatch, org } = useStore();
  const letter = state.letters.find((l) => l.id === given.id) ?? given;
  const employee = org.get(letter.employeeId)!;
  const d = letterDocument(letter, employee, state.settings.company);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [reply, setReply] = useState("");
  const canReply = letter.kind === "Warning" && !letter.response && state.user.employeeId === letter.employeeId;
  const text = [d.company.name, d.company.details, `Date: ${d.date}`, `Reference: ${d.reference}`, d.to.join("\n"), d.greeting, d.title, ...d.body, "Yours sincerely,", d.signedBy].join("\n\n");
  return (
    <Drawer title={letter.kind} onClose={onClose}>
      <div className="letter-tools"><span className="actions">
        <button disabled={busy} onClick={async () => { setBusy(true); setMessage("Making the PDF…"); setMessage(await downloadLetter(d)); setBusy(false); }}>Download PDF</button>
        {canPrint && <button className="quiet" onClick={() => window.print()}>Print</button>}
        <button className="quiet" onClick={async () => setMessage(await copyText(text, "Letter copied"))}>Copy text</button>
      </span><WarningBadge letter={letter} /><p role="status">{message}</p></div>
      <article className="paper letter letter-page">
        <header className="letter-head"><span className="brand-mark" aria-hidden="true">{d.company.initials}</span><div><b>{d.company.name}</b><span>{d.company.details}</span></div></header>
        <dl className="letter-meta"><div><dt>Date</dt><dd>{d.date}</dd></div><div><dt>Reference</dt><dd>{d.reference}</dd></div></dl>
        <address>{d.to.map((line, index) => index ? <span key={line}>{line}</span> : <b key={line}>{line}</b>)}</address>
        <p>{d.greeting}</p>
        <h3>{d.title}</h3>
        {d.body.map((paragraph, index) => <p key={index}>{paragraph}</p>)}
        <p className="letter-sign">Yours sincerely,<br /><b>{d.signedBy}</b><br />For {d.company.name}</p>
        {letter.response && <section className="letter-response"><b>Employee's response, {showDate(letter.response.on)}</b><p>{letter.response.text}</p></section>}
      </article>
      {canReply && <form onSubmit={(event) => { event.preventDefault(); dispatch({ type: "respondLetter", id: letter.id, text: reply }); setMessage("Your response was sent to HR."); }}>
        <Field label="Your response" hint="HR keeps it with this letter. You can send it once."><textarea id="letter-reply" rows={5} value={reply} onChange={(event) => setReply(event.target.value)} required /></Field>
        <button disabled={!reply.trim()}>Send response</button>
      </form>}
      {letter.kind === "Warning" && !letter.response && !canReply && <Notice>{employee.name} hasn't responded to this warning.</Notice>}
    </Drawer>
  );
}
