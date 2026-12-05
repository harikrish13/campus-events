import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// T-AI-01 flyer evaluation (P027): calls the REAL AI provider, so it is NOT part of
// `npm test` / CI (vitest.config.ts includes only tests/unit). Run locally with
// `npm run eval:flyers`; the eval refuses to start under CI or without GEMINI_API_KEY.
export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  test: {
    include: ["tests/ai-eval/**/*.eval.ts"],
    environment: "node",
    testTimeout: 15 * 60 * 1000,
  },
});
