/**
 * Adds a fake-data pilot reviewer and, if needed, a sign-in account with no password yet.
 *
 *   gcloud auth application-default login
 *   GOOGLE_CLOUD_PROJECT=your-project npm run add-reviewer -- reviewer@example.com [--admin] [--name Ada] [--employee KM-00006]
 *
 * The person chooses a password with "First time here" on the sign-in screen, or uses Google if that email is a Google account.
 */
import { applicationDefault, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore, FieldValue } from "firebase-admin/firestore";

const args = process.argv.slice(2);
const email = args.find((value) => !value.startsWith("--"))?.trim().toLowerCase();
const admin = args.includes("--admin");
const name = args.includes("--name") ? args[args.indexOf("--name") + 1] ?? "" : "";
const employeeId = args.includes("--employee") ? args[args.indexOf("--employee") + 1] ?? null : null;

if (!email || !email.includes("@") || email.includes("/") || (employeeId && !/^KM-\d{5}$/.test(employeeId))) {
  console.error("Usage: npm run add-reviewer -- reviewer@example.com [--admin] [--name Ada] [--employee KM-00006]");
  process.exit(1);
}

initializeApp({ projectId: process.env.GOOGLE_CLOUD_PROJECT, ...(process.env.FIREBASE_AUTH_EMULATOR_HOST ? {} : { credential: applicationDefault() }) });
const auth = getAuth();
const db = getFirestore();

let created = false;
const user = await auth.getUserByEmail(email).catch((error) => {
  if (error.code !== "auth/user-not-found") throw error;
  created = true;
  return auth.createUser({ email });
});
const ref = db.collection("reviewers").doc(email);
const existing = await ref.get();
await ref.set({
  email,
  name: String(name).slice(0, 80),
  role: admin ? "admin" : "reviewer",
  status: "active",
  employeeId,
  createdAt: existing.exists ? existing.data().createdAt : FieldValue.serverTimestamp(),
  updatedAt: FieldValue.serverTimestamp(),
  createdBy: existing.exists ? existing.data().createdBy : "add-reviewer-script",
}, { merge: true });
console.log(`${email} is an active ${admin ? "organiser" : "reviewer"}${created ? " and a new sign-in account was created" : ""}. They still need to choose a password or use Google.`);
console.log(`Auth uid: ${user.uid}`);
