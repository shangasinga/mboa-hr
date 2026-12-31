import { initializeApp } from "firebase/app";
import { GoogleAuthProvider, browserSessionPersistence, connectAuthEmulator, initializeAuth, browserPopupRedirectResolver, onIdTokenChanged, sendPasswordResetEmail, signInWithEmailAndPassword, signInWithPopup, signOut } from "firebase/auth";

const env = import.meta.env;
export const firebaseApp = initializeApp({ apiKey: env.VITE_FIREBASE_API_KEY, authDomain: env.VITE_FIREBASE_AUTH_DOMAIN, projectId: env.VITE_FIREBASE_PROJECT_ID, appId: env.VITE_FIREBASE_APP_ID });
const auth = initializeAuth(
  firebaseApp,
  // Factory computers are shared, so closing the tab signs the person out.
  { persistence: browserSessionPersistence, popupRedirectResolver: browserPopupRedirectResolver },
);
if (env.VITE_FIREBASE_AUTH_EMULATOR) connectAuthEmulator(auth, env.VITE_FIREBASE_AUTH_EMULATOR, { disableWarnings: true });

export interface SignedIn { uid: string; email: string; emailVerified: boolean; employeeId?: string }
export interface SignInStatus { who: SignedIn | null; problem?: string }

const verificationProblem = "We couldn't verify your sign-in. Check your connection and try again.";

/** The employee ID comes from a claim that only the admin script can set, so nobody can choose their own. */
export const watchSignIn = (tell: (status: SignInStatus) => void) => {
  let version = 0;
  let stopped = false;
  const unsubscribe = onIdTokenChanged(auth, async (user) => {
    if (stopped) return;
    const current = ++version;
    if (!user) return tell({ who: null });
    try {
      const { claims } = await user.getIdTokenResult();
      if (stopped || current !== version) return;
      tell({ who: { uid: user.uid, email: user.email ?? "", emailVerified: user.emailVerified, employeeId: typeof claims.employeeId === "string" ? claims.employeeId : undefined } });
    } catch {
      if (stopped || current !== version) return;
      tell({ who: null, problem: verificationProblem });
    }
  }, () => {
    if (stopped) return;
    version += 1;
    tell({ who: null, problem: verificationProblem });
  });
  return () => {
    stopped = true;
    version += 1;
    unsubscribe();
  };
};

export const withPassword = (email: string, password: string) => signInWithEmailAndPassword(auth, email, password);
/** A popup, because browsers that block third-party storage lose a redirect's result when the app and authDomain are on different sites.
 * It loads https://apis.google.com, which the Content-Security-Policy in firebase.json must allow. */
export async function withGoogle() {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  await signInWithPopup(auth, provider);
}
export const sendReset = (email: string) => sendPasswordResetEmail(auth, email);
export const leave = () => signOut(auth);

/** Never says whether the email or the password was wrong, because that tells a stranger who works here. */
export function explain(error: unknown): string {
  const code = (error as { code?: string }).code ?? "";
  if (/popup-closed|cancelled-popup/.test(code)) return "The Google window was closed before you finished.";
  if (/popup-blocked/.test(code)) return "Your browser blocked the Google window. Allow pop-ups for this site and try again.";
  if (/too-many-requests/.test(code)) return "Too many tries. Wait a few minutes, or set a new password.";
  if (/network-request-failed/.test(code)) return "You seem to be offline. Check the connection and try again.";
  if (/user-disabled/.test(code)) return "This account is turned off. Ask HR.";
  if (/invalid-credential|user-not-found|wrong-password|invalid-email/.test(code)) return "The email or password isn't right.";
  if (/unauthorized-domain|operation-not-allowed|admin-restricted-operation|configuration-not-found/.test(code)) return "This way of signing in isn't set up. Ask the pilot organiser.";
  if (/web-storage-unsupported|operation-not-supported/.test(code)) return "This browser blocked Google sign-in. Allow cookies for this site and try again.";
  return "Sign-in didn't work. Try again.";
}
