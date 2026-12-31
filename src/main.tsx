import { StrictMode, Suspense, lazy, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { ReviewProvider } from "./screens/review";
import { StoreProvider } from "./state/store";
import { ToastProvider } from "./ui/kit";
import "./styles.css";

/** Set in vite.config.ts: true when the build has Firebase settings. Otherwise Firebase is left out of the app. */
declare const __SIGN_IN__: boolean;
const SignInGate = __SIGN_IN__ ? lazy(() => import("./auth/SignIn")) : null;
const Start = ({ children }: { children: ReactNode }) => (SignInGate ? <Suspense fallback={null}><SignInGate>{children}</SignInGate></Suspense> : <StoreProvider>{children}</StoreProvider>);

createRoot(document.getElementById("root")!).render(<StrictMode><Start><ReviewProvider><ToastProvider><App /></ToastProvider></ReviewProvider></Start></StrictMode>);
