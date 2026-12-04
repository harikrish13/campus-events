// Friendly messages for the host-application RPCs (P020). The functions raise fixed
// SQLSTATEs (migration 4); anything else becomes the generic message, never raw text.

export const HOST_MESSAGES = {
  notAvailable: "This application isn't available.",
  alreadyDecided: "This application was already decided.",
  reasonRequired: "Please give a reason.",
  generic: "Something went wrong. Please try again.",
} as const;

type RpcErrorLike = { code?: string; message?: string };

export function hostDecisionErrorMessage(err: RpcErrorLike): string {
  switch (err.code) {
    case "P0002":
      return HOST_MESSAGES.notAvailable; // not found / not allowed / own application — same text
    case "55000":
      return HOST_MESSAGES.alreadyDecided;
    case "22023":
      return HOST_MESSAGES.reasonRequired;
    default:
      return HOST_MESSAGES.generic;
  }
}
