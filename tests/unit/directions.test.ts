import { describe, expect, it } from "vitest";
import { directionsLinks } from "@/features/maps/directions";

// T-EVT-03 (FR-12, US-04 AC2, ADR-007): "Get directions" opens Google / Apple Maps at the pin.

describe("T-EVT-03: directions links", () => {
  it("builds Google and Apple Maps directions URLs to the pin", () => {
    expect(directionsLinks(35.3071, -80.7337)).toEqual({
      google: "https://www.google.com/maps/dir/?api=1&destination=35.3071%2C-80.7337",
      apple: "https://maps.apple.com/?daddr=35.3071%2C-80.7337",
    });
  });

  it("rounds to 6 decimals (about 10 cm)", () => {
    expect(directionsLinks(35.30712345678, -80.73370000001)?.google).toContain("destination=35.307123%2C-80.7337");
  });

  it("returns null for a missing or invalid pin (online events get no directions)", () => {
    expect(directionsLinks(null, null)).toBeNull();
    expect(directionsLinks(Number.NaN, 1)).toBeNull();
    expect(directionsLinks(91, 0)).toBeNull();
    expect(directionsLinks(0, -181)).toBeNull();
  });
});
