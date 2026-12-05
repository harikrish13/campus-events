import { describe, expect, it } from "vitest";
import { checkFlyer, FLYER_MAX_BYTES, sniffImageType } from "@/features/events/flyer";

// T-EVT-04 (FR-13, US-06 AC4): the Server Action checks the file signature (magic bytes),
// not the name or the browser-supplied type, and the 4 MB limit (D-074: was 5 MB; lowered
// so a flyer plus the form fields stays under Vercel Hobby's 4.5 MB request-body cap).

const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d]);
const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1]);
const webp = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x24, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]);
const text = new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'></svg>");
const riffWave = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x24, 0, 0, 0, 0x57, 0x41, 0x56, 0x45]);

describe("T-EVT-04: flyer file checks", () => {
  it("recognises JPEG, PNG and WebP by their signatures", () => {
    expect(sniffImageType(png)).toEqual({ ext: "png", contentType: "image/png" });
    expect(sniffImageType(jpeg)).toEqual({ ext: "jpg", contentType: "image/jpeg" });
    expect(sniffImageType(webp)).toEqual({ ext: "webp", contentType: "image/webp" });
  });

  it("rejects a non-image renamed to .png (SVG/text, other RIFF files, empty, truncated)", () => {
    expect(sniffImageType(text)).toBeNull();
    expect(sniffImageType(riffWave)).toBeNull();
    expect(sniffImageType(new Uint8Array())).toBeNull();
    expect(sniffImageType(png.slice(0, 4))).toBeNull();
  });

  it("rejects files over 4 MB and accepts exactly 4 MB (D-074)", () => {
    expect(checkFlyer(FLYER_MAX_BYTES + 1, png)).toEqual({ ok: false, error: expect.stringMatching(/4 MB/) });
    expect(checkFlyer(FLYER_MAX_BYTES, png)).toEqual({ ok: true, type: { ext: "png", contentType: "image/png" } });
    expect(FLYER_MAX_BYTES).toBe(4 * 1024 * 1024);
  });

  it("D-074: the largest allowed flyer plus 64 KiB of form fields fits Vercel Hobby's 4.5 MB body cap", () => {
    // 4.5 MB read as the smaller decimal value (4 500 000 bytes), so the margin holds either way.
    expect(FLYER_MAX_BYTES + 64 * 1024).toBeLessThan(4_500_000);
  });

  it("returns a friendly error for a disguised file", () => {
    expect(checkFlyer(text.length, text)).toEqual({ ok: false, error: expect.stringMatching(/JPG, PNG or WebP/) });
  });
});
