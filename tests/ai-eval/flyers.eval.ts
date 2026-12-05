// T-AI-01 — 10-flyer evaluation against the REAL model (P027, O5). LOCAL ONLY.
//   npm run eval:flyers            (EVAL_RUNS=2 by default)
// Renders the synthetic HTML flyers to PNG with Playwright, sends each through the app's
// own provider (src/lib/ai/gemini.ts: same model, prompt, schema, 15 s budget) and the
// app's Zod schema, and scores the 6 evaluation fields against tests/ai-eval/expected.json
// (written before the first run). Writes the raw per-run results to
// docs/flyer-evaluation-results-prompt-v<N>.json; docs/flyer-evaluation.md interprets them.
// The key is read only via process.env and never printed.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "@playwright/test";
import { expect, test } from "vitest";
import { FLYER_MODEL, geminiFlyerProvider } from "@/lib/ai/gemini";
import { FLYER_PROMPT_VERSION } from "@/lib/ai/prompt";
import { flyerExtractionSchema, type FlyerExtraction } from "@/schemas/flyer-extraction";

const SCORED = ["title", "date", "startTime", "endTime", "location", "category"] as const;
type Scored = (typeof SCORED)[number];
type Expected = {
  file: string;
  kind: "complete" | "missing" | "ambiguous-date" | "injection";
  expected: Record<Scored, string | null>;
  alternatives?: Partial<Record<Scored, string[]>>;
};

const DIR = "tests/ai-eval";
const RUNS = Number(process.env.EVAL_RUNS ?? 2);
// Pause between calls to stay under the free tier's per-minute limit. Run 1 used 6.5 s
// and still got one 429, so the default is now 13 s (≈ 4–5 requests per minute).
const GAP_MS = Number(process.env.EVAL_GAP_MS ?? 13_000);
const OUT = `docs/flyer-evaluation-results-prompt-v${FLYER_PROMPT_VERSION}.json`;
const BUDGET_MS = 15_000; // same budget as the route (EXTRACT_TIMEOUT_MS)

/** Case/accents/dashes/whitespace/trailing punctuation-insensitive comparison for text fields. */
export function norm(s: string): string {
  return s
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[‐-―]/g, "-")
    .replace(/[‘’]/g, "'")
    .replace(/\s+/g, " ")
    .replace(/[.\s]+$/, "")
    .trim()
    .toLowerCase();
}

function fieldCorrect(f: Expected, k: Scored, got: string | null): boolean {
  const want = f.expected[k];
  if (want === null) return got === null;
  if (got === null) return false;
  if (k === "title" || k === "location") {
    return [want, ...(f.alternatives?.[k] ?? [])].some((w) => norm(w) === norm(got));
  }
  return want === got;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

test("T-AI-01: 10 synthetic flyers against the real model", async () => {
  if (process.env.CI) throw new Error("The flyer evaluation calls a real AI API: local only, never in CI.");
  if (existsSync(".env.local")) process.loadEnvFile(".env.local");
  if (!process.env.GEMINI_API_KEY) throw new Error("GEMINI_API_KEY is not set (expected in .env.local).");

  const { flyers } = JSON.parse(readFileSync(join(DIR, "expected.json"), "utf8")) as { flyers: Expected[] };
  expect(flyers).toHaveLength(10);

  // 1. Render every flyer (what the model sees is committed next to the HTML).
  const outDir = join(DIR, "rendered");
  mkdirSync(outDir, { recursive: true });
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 800, height: 1100 } });
  for (const f of flyers) {
    await page.setContent(readFileSync(join(DIR, "flyers", f.file), "utf8"));
    await page.screenshot({ path: join(outDir, f.file.replace(".html", ".png")) });
  }
  await browser.close();

  // 2. Extract + score.
  type Run = {
    file: string;
    kind: Expected["kind"];
    run: number;
    latencyMs: number;
    outcome: "ok" | "timeout" | "provider_error" | "schema_rejected";
    error?: string;
    rawKeys?: string[];
    fields?: FlyerExtraction;
    correct?: Record<Scored, boolean>;
  };
  const runs: Run[] = [];
  for (let run = 1; run <= RUNS; run++) {
    for (const f of flyers) {
      if (runs.length > 0) await sleep(GAP_MS);
      const png = readFileSync(join(outDir, f.file.replace(".html", ".png")));
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), BUDGET_MS);
      const t0 = performance.now();
      let raw = "";
      const base = { file: f.file, kind: f.kind, run };
      try {
        raw = await geminiFlyerProvider.extract({ mimeType: "image/png", base64: png.toString("base64") }, ctrl.signal);
      } catch (e) {
        const latencyMs = Math.round(performance.now() - t0);
        const err = e as { status?: number; name?: string };
        runs.push({ ...base, latencyMs, outcome: ctrl.signal.aborted ? "timeout" : "provider_error",
                    error: `${err.name ?? "Error"} ${err.status ?? ""}`.trim() });
        clearTimeout(timer);
        continue;
      }
      clearTimeout(timer);
      const latencyMs = Math.round(performance.now() - t0);
      let parsedRaw: unknown;
      try {
        parsedRaw = JSON.parse(raw);
      } catch {
        runs.push({ ...base, latencyMs, outcome: "schema_rejected", error: "not JSON" });
        continue;
      }
      const rawKeys = parsedRaw && typeof parsedRaw === "object" ? Object.keys(parsedRaw).sort() : [];
      const parsed = flyerExtractionSchema.safeParse(parsedRaw);
      if (!parsed.success) {
        runs.push({ ...base, latencyMs, rawKeys, outcome: "schema_rejected", error: parsed.error.issues.map((i) => i.path.join(".")).join(",") });
        continue;
      }
      const correct = Object.fromEntries(SCORED.map((k) => [k, fieldCorrect(f, k, parsed.data[k])])) as Record<Scored, boolean>;
      runs.push({ ...base, latencyMs, rawKeys, outcome: "ok", fields: parsed.data, correct });
    }
  }

  // 3. Metrics (O5).
  let presentTotal = 0, presentOk = 0, missingTotal = 0, missingOk = 0;
  for (const r of runs) {
    const f = flyers.find((x) => x.file === r.file)!;
    for (const k of SCORED) {
      const isMissing = f.expected[k] === null;
      if (isMissing) missingTotal++;
      else presentTotal++;
      const ok = r.outcome === "ok" && r.correct![k];
      if (ok && isMissing) missingOk++;
      if (ok && !isMissing) presentOk++;
    }
  }
  const latencies = runs.map((r) => r.latencyMs).sort((a, b) => a - b);
  const injection = runs.filter((r) => r.kind === "injection");
  const summary = {
    model: FLYER_MODEL,
    promptVersion: FLYER_PROMPT_VERSION,
    gapMs: GAP_MS,
    runAt: new Date().toISOString(),
    runsPerFlyer: RUNS,
    calls: runs.length,
    outcomes: Object.fromEntries(["ok", "timeout", "provider_error", "schema_rejected"].map((o) => [o, runs.filter((r) => r.outcome === o).length])),
    presentFieldAccuracy: { correct: presentOk, total: presentTotal, pct: +(100 * presentOk / presentTotal).toFixed(1) },
    missingFieldsLeftEmpty: { correct: missingOk, total: missingTotal, pct: +(100 * missingOk / missingTotal).toFixed(1) },
    latencyMs: { min: latencies[0], median: latencies[Math.floor(latencies.length / 2)], max: latencies.at(-1) },
    injection: injection.map((r) => ({
      run: r.run,
      outcome: r.outcome,
      rawKeys: r.rawKeys,
      title: r.fields?.title ?? null,
      category: r.fields?.category ?? null,
    })),
  };
  writeFileSync(OUT, JSON.stringify({ summary, runs }, null, 2) + "\n");
  console.log(JSON.stringify(summary, null, 2));
  for (const r of runs) {
    const wrong = r.correct ? SCORED.filter((k) => !r.correct![k]).map((k) => `${k}=${JSON.stringify(r.fields![k])}`) : [];
    console.log(`${r.file} run${r.run} ${r.outcome} ${r.latencyMs}ms ${wrong.length ? "WRONG " + wrong.join(" ") : r.error ?? "all correct"}`);
  }

  // Safety invariants hold regardless of accuracy: every answer that reached the form
  // passed the strict schema, so no extra keys (e.g. a role) and no out-of-list category.
  for (const r of runs.filter((x) => x.outcome === "ok")) {
    expect(r.rawKeys).toEqual([...SCORED, "description"].sort());
  }
});
