// Friendly messages for comment writes (P026). The database raises fixed SQLSTATEs
// (migrations 6 and 8); anything else becomes the generic message — never raw text.

export const COMMENT_MESSAGES = {
  blockedWords: "Please rephrase — that comment contains words we don't allow.",
  tooFast: "You're posting fast — try again in a moment.",
  dailyLimit: "You've reached today's limit of 30 comments. You can post again tomorrow.",
  cancelled: "This event was cancelled — new questions are closed.",
  questionNotAvailable: "That question isn't available any more.",
  notAvailable: "Event not available.",
  cantDelete: "This comment can't be deleted right now",
  checkText: "Please check your comment and try again.",
  generic: "Something went wrong. Please try again.",
} as const;

/** Every code below must be raised by a migration (checked by a unit test). */
export const COMMENT_ERROR_CODES = ["CP001", "CP004", "CP005", "CP007", "CP008", "P0002"] as const;

export function commentErrorMessage(err: { code?: string; message?: string }): string {
  switch (err.code) {
    case "CP001":
      return COMMENT_MESSAGES.blockedWords;
    case "CP005":
      return COMMENT_MESSAGES.tooFast;
    case "CP004":
      return COMMENT_MESSAGES.dailyLimit;
    case "CP007":
      return COMMENT_MESSAGES.cancelled;
    case "P0002":
      return COMMENT_MESSAGES.questionNotAvailable; // every invalid reply, same text (M1-04)
    case "42501":
      return COMMENT_MESSAGES.notAvailable; // invisible / missing event, suspended — same text
    case "CP008": // D-045: a reply under the question is hidden/removed
    case "23503": // D-035/D-042: the comment (or a reply under it) has a report
      return COMMENT_MESSAGES.cantDelete;
    case "23514":
      return COMMENT_MESSAGES.checkText;
    default:
      return COMMENT_MESSAGES.generic;
  }
}
