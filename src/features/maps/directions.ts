// FR-12 / ADR-007: "Get directions" hands off to Google / Apple Maps at the event's pin
// (building-level; the room note gives indoor guidance). No in-app navigation.

export type DirectionsLinks = { google: string; apple: string };

export function directionsLinks(lat: number | null, lng: number | null): DirectionsLinks | null {
  if (lat === null || lng === null || !Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  const round = (n: number) => String(Math.round(n * 1e6) / 1e6);
  const dest = `${round(lat)},${round(lng)}`;
  return {
    google: `https://www.google.com/maps/dir/?${new URLSearchParams({ api: "1", destination: dest })}`,
    apple: `https://maps.apple.com/?${new URLSearchParams({ daddr: dest })}`,
  };
}
