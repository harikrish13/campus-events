// D-068 (Hari, P027): the fake flyer provider must never be part of a production build.
// It lives only in tests/ (Vitest, NODE_ENV=test) and is injected with vi.mock. This guard
// fails if src/ ever imports test code, contains a fake/mock provider, or adds a switch
// that could select one at runtime.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? files(p) : /\.(ts|tsx)$/.test(n) ? [p] : [];
  });
}
const src = files("src").filter((f) => !f.endsWith(join("types", "database.ts")));

describe("no fake provider in production code (D-068)", () => {
  it("no file in src/ imports from tests/ or a helper named like a fake", () => {
    const offenders = src.filter((f) => /from\s+["'][^"']*(tests\/|fake-flyer|\/fake)/i.test(readFileSync(f, "utf8")));
    expect(offenders).toEqual([]);
  });

  it("the AI and route code mention no fake/mock provider and no provider-selection flag", () => {
    const aiCode = src.filter((f) => /[\\/](lib[\\/]ai|api[\\/]flyer|features[\\/]flyer-ai)[\\/]/.test(f));
    expect(aiCode.length).toBeGreaterThanOrEqual(4);
    for (const f of aiCode) {
      const code = readFileSync(f, "utf8");
      expect(code, f).not.toMatch(/\b(Fake|Mock)\w*Provider\b/);
      expect(code, f).not.toMatch(/NODE_ENV|FLYER_AI_|FAKE_AI|AI_PROVIDER/);
    }
  });

  it("the route handler always uses the Gemini provider", () => {
    const route = readFileSync("src/app/api/flyer/extract/route.ts", "utf8");
    expect(route).toMatch(/import \{[^}]*geminiFlyerProvider[^}]*\} from "@\/lib\/ai\/gemini"/);
  });
});
