import { afterEach, describe, expect, it, vi } from "vitest";
import { getSupabasePublishableKey, getSupabaseUrl } from "@/lib/supabase/env";

// The app must fail loudly (not silently fall back) when Supabase config is missing.
describe("Supabase env helpers", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("returns the configured URL and publishable key", () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://127.0.0.1:54321");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test");

    expect(getSupabaseUrl()).toBe("http://127.0.0.1:54321");
    expect(getSupabasePublishableKey()).toBe("sb_publishable_test");
  });

  it("throws a helpful error when the URL is missing", () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    expect(() => getSupabaseUrl()).toThrow(/NEXT_PUBLIC_SUPABASE_URL/);
  });

  it("throws a helpful error when the publishable key is missing", () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "");
    expect(() => getSupabasePublishableKey()).toThrow(/NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY/);
  });
});
