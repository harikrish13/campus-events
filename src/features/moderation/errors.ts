// Friendly messages for moderate_content (migration 4/5 error codes); never raw text.

export const MODERATION_MESSAGES = {
  notAvailable: "Event not available.",
  stateChanged: "That action isn't possible any more — the event's state changed. Reload the page.",
  notAllowed: "You can't moderate this content.",
  reasonRequired: "Please give a reason.",
  generic: "Something went wrong. Please try again.",
} as const;

export function moderationErrorMessage(err: { code?: string }): string {
  switch (err.code) {
    case "P0002":
      return MODERATION_MESSAGES.notAvailable; // missing / not allowed — same text (I5)
    case "55000":
      return MODERATION_MESSAGES.stateChanged;
    case "42501":
      return MODERATION_MESSAGES.notAllowed; // own or an admin's content (D-048)
    case "22023":
      return MODERATION_MESSAGES.reasonRequired;
    default:
      return MODERATION_MESSAGES.generic;
  }
}
