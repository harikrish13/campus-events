// Friendly messages for event writes (P024). The database raises fixed SQLSTATEs
// (migration 6, CP001–CP006); anything else becomes the generic message, never raw text.

export const EVENT_MESSAGES = {
  blockedWords: "Please rephrase — the text contains words we don't allow.",
  outsideArea: "The pin must be inside the event area.",
  flyer: "That flyer couldn't be attached. Please upload it again.",
  dailyLimit: "You've reached today's limit of 5 events. You can post again tomorrow.",
  tooFast: "You're posting fast — try again in a moment.",
  cancelled: "A cancelled event can't be edited.",
  checkFields: "Please check the fields and try again.",
  notAvailable: "Event not available.",
  generic: "Something went wrong. Please try again.",
} as const;

/** Every code below must be raised by a migration (checked by a unit test). */
export const EVENT_ERROR_CODES = ["CP001", "CP002", "CP003", "CP004", "CP005", "CP006"] as const;

type DbErrorLike = { code?: string; message?: string };

export function eventErrorMessage(err: DbErrorLike): string {
  switch (err.code) {
    case "CP001":
      return EVENT_MESSAGES.blockedWords;
    case "CP002":
      return EVENT_MESSAGES.outsideArea;
    case "CP003":
      return EVENT_MESSAGES.flyer;
    case "CP004":
      return EVENT_MESSAGES.dailyLimit;
    case "CP005":
      return EVENT_MESSAGES.tooFast;
    case "CP006":
      return EVENT_MESSAGES.cancelled;
    case "23514":
      return EVENT_MESSAGES.checkFields;
    default:
      return EVENT_MESSAGES.generic; // incl. 42501 (no host role, suspended) — never raw
  }
}
