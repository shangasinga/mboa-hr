import { defineConfig } from "vitest/config";
import { loadEnv, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

/** Optional single-file output for a sandboxed review, separate from the Firebase build. */
const plainScript: Plugin = {
  name: "plain-script",
  apply: "build",
  transformIndexHtml: { order: "post", handler: (html) => html.replace(/type="module" crossorigin/, "defer").replace(/ crossorigin(?= href)/g, "") },
};

export default defineConfig(({ mode }) => {
  const sandbox = mode === "sandbox";
  return {
    base: sandbox ? "./" : "/",
    define: { __SIGN_IN__: JSON.stringify(Boolean(loadEnv(mode, process.cwd(), "VITE_").VITE_FIREBASE_API_KEY)) },
    plugins: [react(), ...(sandbox ? [plainScript] : [])],
    test: { include: ["src/**/*.test.ts", "src/**/*.test.tsx"] },
    build: sandbox ? { rollupOptions: { output: { format: "iife", inlineDynamicImports: true, entryFileNames: "app.js", assetFileNames: "[name][extname]" } } } : undefined,
  };
});
