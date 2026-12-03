import { describe, expect, it } from "vitest";
import { cn } from "@/lib/utils";

// P012 smoke test: Vitest runs, TypeScript compiles, and the `@/` alias resolves.
describe("toolchain smoke", () => {
  it("resolves @/ imports and merges Tailwind classes", () => {
    expect(cn("px-2 py-1", "px-4")).toBe("py-1 px-4");
  });
});
