import { z } from "zod";
import { HTTPS_URL_PATTERN } from "./url";

/** Proof link rule (FR-06, M1-11) — the shared https link rule (see ./url.ts). */
export const PROOF_URL_PATTERN = HTTPS_URL_PATTERN;

const requiredText = (max: number, label: string) =>
  z.string().trim().min(1, `Enter ${label}.`).max(max, `Use at most ${max} characters.`);

export const hostApplicationSchema = z.object({
  orgName: requiredText(200, "the organization's name"),
  orgRole: requiredText(200, "your role in it"),
  description: requiredText(2000, "a short description"),
  proofUrl: z
    .string()
    .trim()
    .max(500, "Use at most 500 characters.")
    .regex(new RegExp(PROOF_URL_PATTERN), "Use a full https:// link to a page about your organization."),
});

export type HostApplicationInput = z.infer<typeof hostApplicationSchema>;

export const rejectReasonSchema = requiredText(500, "a reason");
