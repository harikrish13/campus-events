import { describe, expect, it } from "vitest";
import { safeNextPath } from "@/features/auth/redirect";

// P019 / NFR-16: the return URL (?next=) may only point back into this app.
// Anything else falls back to "/", so login can't be turned into an open redirect.
describe("safeNextPath", () => {
  it("keeps same-origin relative paths, including query and hash", () => {
    expect(safeNextPath("/profile")).toBe("/profile");
    expect(safeNextPath("/events/abc?tab=qa#q1")).toBe("/events/abc?tab=qa#q1");
  });

  it.each([
    ["absolute URL", "https://evil.example/phish"],
    ["protocol-relative URL", "//evil.example"],
    ["backslash trick", "/\\evil.example"],
    ["encoded backslash", "/%5Cevil.example"],
    ["javascript: URL", "javascript:alert(1)"],
    ["relative without slash", "profile"],
    ["empty", ""],
    ["control character", "/pro\nfile"],
  ])("rejects %s", (_label, value) => {
    expect(safeNextPath(value)).toBe("/");
  });

  it("rejects non-strings and uses the given fallback", () => {
    expect(safeNextPath(null)).toBe("/");
    expect(safeNextPath(undefined, "/profile")).toBe("/profile");
    expect(safeNextPath(42)).toBe("/");
  });

  it("does not bounce back into auth pages", () => {
    expect(safeNextPath("/login")).toBe("/");
    expect(safeNextPath("/signup?x=1")).toBe("/");
    expect(safeNextPath("/auth/confirm?token_hash=x")).toBe("/");
  });
});
