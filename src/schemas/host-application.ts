import { z } from "zod";

/**
 * Proof link rule (FR-06, M1-11): https, a real host name (letters, digits, hyphens,
 * at least one dot), optional port, then a path/query/fragment — and nothing that
 * could hide another host (no "user@host" userinfo, no backslashes, no spaces).
 * The SAME text is used in the database CHECK (migration 4); a unit test compares them.
 */
export const PROOF_URL_PATTERN = String.raw`^https://[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+(:[0-9]{1,5})?([/?#]\S*)?$`;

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
