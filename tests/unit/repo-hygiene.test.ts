import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// D-062 (Hari): Playwright storageState files hold real session tokens. They live in the
// git-ignored tests/e2e/.auth/ and must never be committed. Runs in CI on every push.

describe("D-062: E2E session files stay out of Git", () => {
  it(".gitignore ignores tests/e2e/.auth/", () => {
    const gitignore = readFileSync(join(process.cwd(), ".gitignore"), "utf8");
    expect(gitignore.split(/\r?\n/).map((l) => l.trim())).toContain("tests/e2e/.auth/");
  });

  it("Git tracks no file under any .auth/ directory", () => {
    const tracked = execFileSync("git", ["ls-files"], { encoding: "utf8" }).split("\n");
    expect(tracked.filter((f) => /(^|\/)\.auth\//.test(f))).toEqual([]);
  });

  it("Git would ignore a new session file there", () => {
    const ignored = execFileSync("git", ["check-ignore", "-q", "--no-index", "tests/e2e/.auth/moderator.json"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    expect(ignored).toBe(""); // exit code 0 (= ignored); a non-zero exit would throw
  });
});
