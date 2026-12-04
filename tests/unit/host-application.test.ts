import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { hostDecisionErrorMessage, HOST_MESSAGES } from "@/features/hosts/errors";
import { hostApplicationSchema, PROOF_URL_PATTERN, rejectReasonSchema } from "@/schemas/host-application";

// P020: host application form (FR-06) + moderator decision errors (FR-07/08).
const valid = {
  orgName: "AI Student Club",
  orgRole: "President",
  description: "We run monthly AI talks.",
  proofUrl: "https://clubs.charlotte.edu/org/ai-club",
};

describe("hostApplicationSchema", () => {
  it("accepts a valid application and trims text", () => {
    const r = hostApplicationSchema.parse({ ...valid, orgName: "  AI Student Club  " });
    expect(r.orgName).toBe("AI Student Club");
  });

  it.each([
    ["orgName", ""],
    ["orgName", " \t "],
    ["orgName", "x".repeat(201)],
    ["orgRole", ""],
    ["description", "\n"],
    ["description", "x".repeat(2001)],
  ])("rejects %s = %j", (field, value) => {
    expect(hostApplicationSchema.safeParse({ ...valid, [field]: value }).success).toBe(false);
  });

  it.each([
    "https://club.example",
    "https://clubs.charlotte.edu/org/ai-club?ref=1",
    "https://club.example:8443/about#team",
  ])("accepts proof URL %s", (proofUrl) => {
    expect(hostApplicationSchema.safeParse({ ...valid, proofUrl }).success).toBe(true);
  });

  it.each([
    ["http (not https)", "http://club.example"],
    ["userinfo (phishing form, M1-11)", "https://clubs.charlotte.edu@evil.example/login"],
    ["no host", "https:///no-host"],
    ["host without a dot", "https://localhost/x"],
    ["javascript:", "javascript:alert(1)"],
    ["space inside", "https://club.example/a b"],
    ["backslash after host", "https://club.example\\@evil.example"],
    ["too long", "https://club.example/" + "a".repeat(500)],
  ])("rejects proof URL: %s", (_label, proofUrl) => {
    expect(hostApplicationSchema.safeParse({ ...valid, proofUrl }).success).toBe(false);
  });

  it("uses exactly the same pattern as the database CHECK (migration 4)", () => {
    const dir = join(process.cwd(), "supabase", "migrations");
    const sql = readdirSync(dir).map((f) => readFileSync(join(dir, f), "utf8")).join("\n");
    expect(sql).toContain(`proof_url ~ '${PROOF_URL_PATTERN}'`);
  });
});

describe("rejectReasonSchema", () => {
  it("requires a non-blank reason of at most 500 characters", () => {
    expect(rejectReasonSchema.safeParse("Proof link does not mention the club").success).toBe(true);
    expect(rejectReasonSchema.safeParse(" \t ").success).toBe(false);
    expect(rejectReasonSchema.safeParse("x".repeat(501)).success).toBe(false);
  });
});

describe("hostDecisionErrorMessage (RPC errors → friendly text, never raw)", () => {
  it("maps the RPC's SQLSTATEs", () => {
    expect(hostDecisionErrorMessage({ code: "P0002", message: "Application not available" })).toBe(HOST_MESSAGES.notAvailable);
    expect(hostDecisionErrorMessage({ code: "55000", message: "Application already decided" })).toBe(HOST_MESSAGES.alreadyDecided);
    expect(hostDecisionErrorMessage({ code: "22023", message: "A reason is required" })).toBe(HOST_MESSAGES.reasonRequired);
  });

  it("anything else is generic", () => {
    expect(hostDecisionErrorMessage({ code: "42501", message: "permission denied for function" })).toBe(HOST_MESSAGES.generic);
    expect(hostDecisionErrorMessage({ message: "fetch failed" })).toBe(HOST_MESSAGES.generic);
  });
});
