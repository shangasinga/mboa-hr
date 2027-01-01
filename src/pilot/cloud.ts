import { connectFirestoreEmulator, collection, doc, getDoc, getDocs, getFirestore, serverTimestamp, setDoc, updateDoc, deleteDoc } from "firebase/firestore";
import { firebaseApp } from "../auth/firebase";
import { APP_VERSION, QUESTIONS } from "./questions";
import { answeredCount, cleanAnswers, moduleAnswers, moduleDocId, reviewerEmail, validReviewer, type FeedbackDoc, type ModuleFeedbackDoc, type PilotSessionDoc, type Reviewer } from "./schema";

const env = import.meta.env;
const db = getFirestore(firebaseApp);
if (env.VITE_FIREBASE_FIRESTORE_EMULATOR) {
  const [host, port] = String(env.VITE_FIREBASE_FIRESTORE_EMULATOR).split(":");
  connectFirestoreEmulator(db, host, Number(port || 8080));
}

const asReviewer = (email: string, data: Record<string, unknown> | undefined): Reviewer | null => {
  if (!data) return null;
  const reviewer: Reviewer = {
    email,
    name: typeof data.name === "string" ? data.name : "",
    role: data.role === "admin" ? "admin" : "reviewer",
    status: data.status === "disabled" ? "disabled" : "active",
    employeeId: typeof data.employeeId === "string" ? data.employeeId : null,
  };
  return validReviewer(reviewer) ? reviewer : null;
};

export async function loadReviewer(email: string) {
  const id = reviewerEmail(email);
  const snap = await getDoc(doc(db, "reviewers", id));
  return snap.exists() ? asReviewer(id, snap.data()) : null;
}

export async function createBootstrapAdmin(email: string) {
  const id = reviewerEmail(email);
  await setDoc(doc(db, "reviewers", id), {
    email: id, name: "", role: "admin", status: "active", employeeId: null,
    createdAt: serverTimestamp(), updatedAt: serverTimestamp(), createdBy: id,
  });
  return loadReviewer(id);
}

export async function listReviewers() {
  const snap = await getDocs(collection(db, "reviewers"));
  return snap.docs.map((item) => asReviewer(item.id, item.data())).filter((item): item is Reviewer => !!item).sort((a, b) => a.email.localeCompare(b.email));
}

export async function saveReviewer(reviewer: Reviewer, createdBy: string, existing?: Reviewer) {
  if (!validReviewer(reviewer)) throw new Error("Check the reviewer email, role and fake employee ID.");
  const id = reviewerEmail(reviewer.email);
  const payload = { email: id, name: reviewer.name.trim(), role: reviewer.role, status: reviewer.status, employeeId: reviewer.employeeId, updatedAt: serverTimestamp(), createdBy: existing ? undefined : reviewerEmail(createdBy), createdAt: existing ? undefined : serverTimestamp() };
  if (existing) await updateDoc(doc(db, "reviewers", id), { name: payload.name, role: payload.role, status: payload.status, employeeId: payload.employeeId, updatedAt: payload.updatedAt });
  else await setDoc(doc(db, "reviewers", id), { ...payload, createdBy: reviewerEmail(createdBy), createdAt: serverTimestamp() });
}

/** Adds a reviewer, replacing any record already there. Records typed into the Firebase console often lack fields the rules need, so they can't be updated in place. */
export async function addReviewer(reviewer: Reviewer, createdBy: string) {
  if (!validReviewer(reviewer)) throw new Error("Check the reviewer email, role and fake employee ID.");
  const ref = doc(db, "reviewers", reviewerEmail(reviewer.email));
  if ((await getDoc(ref)).exists()) await deleteDoc(ref);
  await saveReviewer(reviewer, createdBy);
}

export async function removeReviewer(email: string) {
  await deleteDoc(doc(db, "reviewers", reviewerEmail(email)));
}

export async function loadFeedback(uid: string) {
  const snap = await getDoc(doc(db, "feedback", uid));
  if (!snap.exists()) return null;
  const data = snap.data();
  return { answers: cleanAnswers((data.answers ?? {}) as Record<string, string>), submitted: data.submitted === true, demoRole: typeof data.demoRole === "string" ? data.demoRole : "" };
}

export async function saveFeedback(uid: string, email: string, answers: Record<string, string>, demoRole: string, submitted: boolean) {
  const clean = cleanAnswers(answers);
  const payload: FeedbackDoc & { submittedAt: unknown; updatedAt: unknown } = {
    uid, email: reviewerEmail(email), appVersion: APP_VERSION, demoRole, answers: clean,
    answered: answeredCount(clean), submitted, submittedAt: submitted ? serverTimestamp() : null, updatedAt: serverTimestamp(),
  };
  await setDoc(doc(db, "feedback", uid), payload);
  await Promise.all(Object.keys(QUESTIONS).map(async (module) => {
    const part = moduleAnswers(module, clean);
    if (!part.answered && !Object.keys(part.answers).length) return;
    const modulePayload: ModuleFeedbackDoc & { updatedAt: unknown } = {
      uid, email: reviewerEmail(email), module, answers: part.answers, answered: part.answered, total: part.total, updatedAt: serverTimestamp(),
    };
    await setDoc(doc(db, "moduleFeedback", moduleDocId(uid, module)), modulePayload);
  }));
}

export async function listFeedback() {
  const snap = await getDocs(collection(db, "feedback"));
  return snap.docs.map((item) => {
    const data = item.data();
    return {
      uid: item.id,
      email: typeof data.email === "string" ? data.email : "",
      demoRole: typeof data.demoRole === "string" ? data.demoRole : "",
      answered: typeof data.answered === "number" ? data.answered : 0,
      submitted: data.submitted === true,
      answers: cleanAnswers((data.answers ?? {}) as Record<string, string>),
      updatedAt: data.updatedAt?.toDate?.() instanceof Date ? data.updatedAt.toDate().toISOString() : "",
    };
  }).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function touchSession(uid: string, email: string, lastRoute: string, demoRole: string, started: boolean) {
  const payload: PilotSessionDoc & { startedAt?: unknown; lastSeenAt: unknown } = {
    uid, email: reviewerEmail(email), lastRoute: lastRoute.slice(0, 40), demoRole: demoRole.slice(0, 80), lastSeenAt: serverTimestamp(),
  };
  const ref = doc(db, "pilotSessions", uid);
  if (started) await setDoc(ref, { ...payload, startedAt: serverTimestamp() });
  else {
    const current = await getDoc(ref);
    if (current.exists()) await updateDoc(ref, { lastSeenAt: payload.lastSeenAt, lastRoute: payload.lastRoute, demoRole: payload.demoRole, email: payload.email, uid });
    else await setDoc(ref, { ...payload, startedAt: serverTimestamp() });
  }
}

export async function listSessions() {
  const snap = await getDocs(collection(db, "pilotSessions"));
  return snap.docs.map((item) => {
    const data = item.data();
    return {
      uid: item.id,
      email: typeof data.email === "string" ? data.email : "",
      lastRoute: typeof data.lastRoute === "string" ? data.lastRoute : "",
      demoRole: typeof data.demoRole === "string" ? data.demoRole : "",
      lastSeenAt: data.lastSeenAt?.toDate?.() instanceof Date ? data.lastSeenAt.toDate().toISOString() : "",
    };
  }).sort((a, b) => b.lastSeenAt.localeCompare(a.lastSeenAt));
}
