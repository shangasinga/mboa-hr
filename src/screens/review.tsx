import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Page, useToast } from "../ui/kit";
import { copyText, saveFile } from "../ui/files";
import { useStore } from "../state/store";
import { useSession } from "../auth/session";
import { ALL_QUESTIONS, APP_VERSION, QUESTIONS } from "../pilot/questions";
import { answeredCount, clipAnswer } from "../pilot/schema";

export { QUESTIONS };

const KEY = "factory-payroll-review-v1";
type Answers = Record<string, string>;
const load = (): Answers => { try { return JSON.parse(localStorage.getItem(KEY) ?? "{}"); } catch { return {}; } };

const Context = createContext<{ answers: Answers; set: (id: string, text: string) => void; cloud: boolean; saveState: string; submit: () => Promise<boolean> }>({ answers: {}, set: () => {}, cloud: false, saveState: "", submit: async () => false });

export function ReviewProvider({ children }: { children: ReactNode }) {
  const session = useSession();
  const { state } = useStore();
  const [answers, setAnswers] = useState(load);
  const [saveState, setSaveState] = useState("");
  const submitted = useRef(false);
  const cloud = Boolean(session.demo && session.uid && session.email);
  const timer = useRef(0);

  useEffect(() => {
    if (!cloud || !session.uid) return;
    let stopped = false;
    void import("../pilot/cloud").then(async ({ loadFeedback }) => {
      const remote = await loadFeedback(session.uid!);
      if (stopped || !remote) return;
      submitted.current = remote.submitted;
      setAnswers((local) => ({ ...local, ...remote.answers }));
    }).catch(() => { if (!stopped) setSaveState("Could not load saved answers."); });
    return () => { stopped = true; };
  }, [cloud, session.uid]);

  /** Resolves to true only when the pilot database accepted the answers. */
  const save = async (next: Answers, send: boolean) => {
    try {
      const { saveFeedback } = await import("../pilot/cloud");
      await saveFeedback(session.uid!, session.email!, next, state.user.role, submitted.current || send);
      if (send) submitted.current = true;
      setSaveState(submitted.current ? "Sent to the pilot organiser." : "Saved.");
      return true;
    } catch {
      setSaveState("Could not save. Check your connection and try again.");
      return false;
    }
  };
  const persist = async (next: Answers, send: boolean) => {
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* Answers stay on screen until the page closes. */ }
    if (!cloud) return false;
    window.clearTimeout(timer.current);
    setSaveState("Saving…");
    if (send) return save(next, true);
    timer.current = window.setTimeout(() => { void save(next, false); }, 700);
    return false;
  };

  const set = (id: string, text: string) => setAnswers((old) => {
    const next = { ...old, [id]: clipAnswer(text) };
    void persist(next, false);
    return next;
  });
  const submit = () => persist(answers, true);
  return <Context.Provider value={{ answers, set, cloud, saveState, submit }}>{children}</Context.Provider>;
}

function Question({ id, text }: { id: string; text: string }) {
  const { answers, set } = useContext(Context);
  return (
    <label className="field question">
      <span>{text}</span>
      <textarea id={`q-${id}`} rows={3} maxLength={4000} value={answers[id] ?? ""} onChange={(e) => set(id, e.target.value)} placeholder="Your answer" />
    </label>
  );
}

export function ScreenQuestions({ route }: { route: string }) {
  const { answers, cloud, saveState } = useContext(Context);
  const set = QUESTIONS[route];
  if (!set) return null;
  const done = set.items.filter(([id]) => answers[id]?.trim()).length;
  return (
    <details className="ask">
      <summary>Questions for the specialist <span>{done} of {set.items.length} answered</span></summary>
      <div>{set.items.map(([id, text]) => <Question key={id} id={id} text={text} />)}</div>
      {route === "shifts" && <p className="notice">Use fake data only. {cloud ? "Answers are saved to the pilot." : "Answers stay in this browser."} <a href="#review">Open specialist review</a>{saveState ? ` · ${saveState}` : ""}</p>}
    </details>
  );
}

export function ReviewScreen() {
  const { answers, cloud, saveState, submit } = useContext(Context);
  const { state } = useStore();
  const toast = useToast();
  const done = answeredCount(answers);
  const text = () => {
    const answersText = Object.values(QUESTIONS).map((s) => `${s.screen}\n${s.items.map(([id, q]) => `Q: ${q}\nA: ${answers[id]?.trim() || "(no answer)"}`).join("\n")}`).join("\n\n");
    const other = answers["other"]?.trim();
    return [`mboaHR pilot feedback`, `Version: ${APP_VERSION}`, `Selected demo role: ${state.user.role}`, "", answersText, ...(other ? ["", `Anything else\n${other}`] : [])].join("\n");
  };
  const copy = async () => toast(await copyText(text(), "Answers copied. Paste them into WhatsApp or an email."));
  const download = async () => toast(await saveFile("factory-hris-pilot-feedback.txt", text(), { mime: "text/plain" }));
  const send = async () => {
    const sent = await submit();
    toast(!cloud ? "Answers stay in this browser. Copy or download them to send them back." : sent ? "Feedback sent to the pilot organiser." : "Feedback was not sent. Try again, or copy your answers and send them to the organiser.");
  };
  return (
    <Page title="Specialist review" intro={`${done} of ${ALL_QUESTIONS.length} questions answered. ${cloud ? "Answers are saved for the pilot organiser." : "Answers are saved only in this browser, so copy or download them and send them back."}${saveState ? ` ${saveState}` : ""}`} actions={<><button className="quiet" onClick={copy}>Copy answers</button><button className="quiet" onClick={download}>Download feedback</button><button onClick={() => { void send(); }}>Send feedback</button></>}>
      {Object.entries(QUESTIONS).map(([route, s]) => (
        <section className="review" key={route}>
          <h2><a href={`#${route}`}>{s.screen}</a></h2>
          <div>{s.items.map(([id, text]) => <Question key={id} id={id} text={text} />)}</div>
        </section>
      ))}
      <section className="review"><h2>Anything else</h2><div><Question id="other" text="What is wrong, missing or unnecessary?" /></div></section>
    </Page>
  );
}
