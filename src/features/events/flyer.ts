// FR-13 / T-EVT-04: flyer files are checked by their signature (magic bytes), never by
// the file name or the browser-supplied type. The bucket repeats the type and size
// limits; direct Storage API uploads skip this check (accepted limitation, D-025).

/**
 * 4 MB (D-074, Hari, P028; FR-13 changed from 5 MB): with the form fields, a flyer must stay
 * under Vercel Hobby's 4.5 MB request-body cap, or Vercel answers 413 before our code runs.
 * The bucket repeats this limit (migration 10).
 */
export const FLYER_MAX_BYTES = 4 * 1024 * 1024;

export type FlyerType = { ext: "jpg" | "png" | "webp"; contentType: "image/jpeg" | "image/png" | "image/webp" };

const startsWith = (bytes: Uint8Array, sig: number[], offset = 0) =>
  bytes.length >= offset + sig.length && sig.every((b, i) => bytes[offset + i] === b);

/** JPEG / PNG / WebP from the first bytes, or null. */
export function sniffImageType(bytes: Uint8Array): FlyerType | null {
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return { ext: "jpg", contentType: "image/jpeg" };
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return { ext: "png", contentType: "image/png" };
  // "RIFF" <size> "WEBP"
  if (startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) && startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8)) {
    return { ext: "webp", contentType: "image/webp" };
  }
  return null;
}

export type FlyerCheck = { ok: true; type: FlyerType } | { ok: false; error: string };

export function checkFlyer(size: number, bytes: Uint8Array): FlyerCheck {
  if (size > FLYER_MAX_BYTES) return { ok: false, error: "The flyer must be 4 MB or smaller." };
  const type = sniffImageType(bytes);
  if (!type) return { ok: false, error: "The flyer must be a JPG, PNG or WebP image." };
  return { ok: true, type };
}
