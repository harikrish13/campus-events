import { describe, expect, it } from "vitest";
import { loginUrlForReturn } from "@/features/auth/redirect";

// T-UI-03 (D-063): a form submitted after the session expired sends the user to
// /login?next=<the page they were on> — only for a same-origin page (no open redirect).

describe("loginUrlForReturn", () => {
  it("returns to the same-origin page the form was on, with its query", () => {
    expect(loginUrlForReturn("http://localhost:3000/host/apply", "localhost:3000")).toBe("/login?next=%2Fhost%2Fapply");
    expect(loginUrlForReturn("http://localhost:3000/explore?q=ai", "localhost:3000")).toBe("/login?next=%2Fexplore%3Fq%3Dai");
  });

  it("ignores a foreign or missing referer", () => {
    expect(loginUrlForReturn("https://evil.example/host/apply", "localhost:3000")).toBe("/login");
    expect(loginUrlForReturn(null, "localhost:3000")).toBe("/login");
    expect(loginUrlForReturn("not a url", "localhost:3000")).toBe("/login");
  });

  it("never returns to an auth page (no loops)", () => {
    expect(loginUrlForReturn("http://localhost:3000/login?next=%2F", "localhost:3000")).toBe("/login");
  });
});
