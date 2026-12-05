// NFR-14 / T-DEP-01 (reset script part), P028: the demo reset script's safety rules and its
// copy of the seed data. Pure functions only — no database is touched.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DEMO_ACCOUNTS, DEMO_EVENTS, resetHour, resolveTarget } from "../../scripts/reset-demo/lib.mjs";

type Account = { id: string; env: string };
type DemoEvent = { id: string; startsInMs: number; durationMs: number };

const REF = "abcdefghijklmnopqrst"; // 20 chars, like a real project ref (fictional)
const passwords = Object.fromEntries((DEMO_ACCOUNTS as Account[]).map((a) => [a.env, "long-enough-pass"]));
const good = { DEMO_SUPABASE_URL: `https://${REF}.supabase.co`, DEMO_SUPABASE_SECRET_KEY: "x", ...passwords };

describe("resolveTarget (refuses anything unsafe)", () => {
  it("accepts the hosted project only when --project-ref matches the URL", () => {
    expect(resolveTarget(["--project-ref", REF], good)).toEqual({ url: good.DEMO_SUPABASE_URL, local: false, ref: REF });
    expect(resolveTarget(["--project-ref", "zzzzzzzzzzzzzzzzzzzz"], good).error).toMatch(/does not match/);
  });

  it.each([
    ["in CI", ["--project-ref", REF], { ...good, CI: "true" }, /CI/],
    ["no target flag", [], good, /exactly one/],
    ["both flags", ["--local", "--project-ref", REF], good, /exactly one/],
    ["http hosted URL", ["--project-ref", REF], { ...good, DEMO_SUPABASE_URL: `http://${REF}.supabase.co` }, /https/],
    ["foreign host", ["--project-ref", REF], { ...good, DEMO_SUPABASE_URL: "https://evil.example" }, /supabase\.co/],
    ["--local with a hosted URL", ["--local"], good, /localhost/],
    ["no secret key", ["--project-ref", REF], { ...good, DEMO_SUPABASE_SECRET_KEY: "" }, /SECRET_KEY/],
    ["a missing password", ["--project-ref", REF], { ...good, DEMO_PASSWORD_ADMIN: "" }, /DEMO_PASSWORD_ADMIN/],
    ["a short password", ["--project-ref", REF], { ...good, DEMO_PASSWORD_HOST: "short" }, /12 characters/],
  ])("refuses %s", (_l, argv, env, msg) => {
    expect(resolveTarget(argv as string[], env as Record<string, string>).error).toMatch(msg as RegExp);
  });

  it("accepts --local only for 127.0.0.1 / localhost", () => {
    expect(resolveTarget(["--local"], { ...good, DEMO_SUPABASE_URL: "http://127.0.0.1:54321" })).toMatchObject({ local: true });
  });

  it("never puts a secret or password value into an error message", () => {
    const env = { ...good, DEMO_SUPABASE_SECRET_KEY: "fake-secret-DO_NOT_PRINT", DEMO_PASSWORD_HOST: "tiny" };
    const msg = resolveTarget(["--project-ref", REF], env).error as string;
    expect(msg).not.toContain("DO_NOT_PRINT");
    expect(msg).not.toContain("tiny");
  });
});

describe("demo data copy matches supabase/seed.sql", () => {
  const seed = readFileSync("supabase/seed.sql", "utf8");
  const ms = (n: number, unit: string) => n * ({ day: 86_400_000, days: 86_400_000, hour: 3_600_000, hours: 3_600_000, minutes: 60_000 } as Record<string, number>)[unit];

  it("the same 6 demo account ids", () => {
    const ids = [...seed.matchAll(/\('(00000000-0000-4000-a000-0000000000\d\d)'::uuid, 'cp-demo-/g)].map((m) => m[1]);
    expect((DEMO_ACCOUNTS as Account[]).map((a) => a.id)).toEqual(ids);
  });

  it("the same 8 demo events with the same start offsets and durations", () => {
    const rows = [...seed.matchAll(/\('(00000000-0000-4000-b000-0000000000\d\d)'::uuid[\s\S]*?interval '(-?\d+) (\w+)', interval '(\d+) (\w+)'/g)];
    const fromSeed = rows.map((m) => ({ id: m[1], startsInMs: ms(Number(m[2]), m[3]), durationMs: ms(Number(m[4]), m[5]) }));
    expect(fromSeed).toHaveLength(8);
    expect(DEMO_EVENTS as DemoEvent[]).toEqual(fromSeed);
  });

  it("resetHour truncates to the top of the UTC hour", () => {
    expect(resetHour(new Date("2026-12-05T18:42:13.5Z")).toISOString()).toBe("2026-12-05T18:00:00.000Z");
  });
});
