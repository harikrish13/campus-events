"use client";

import "leaflet/dist/leaflet.css";
import { CircleMarker, MapContainer, TileLayer, useMapEvents } from "react-leaflet";
import type { EventArea } from "@/schemas/event";

// Leaflet map for the pin picker (FR-10, ADR-007). Loaded only in the browser (see
// pin-picker.tsx). Panning is limited to the university's event area; the database
// re-checks the pin (T-EVT-08). A CircleMarker avoids Leaflet's image-based icons.

export type LatLng = { lat: number; lng: number };

function Events({ onPick, onCenter }: { onPick: (p: LatLng) => void; onCenter: (p: LatLng) => void }) {
  const map = useMapEvents({
    click: (e) => onPick({ lat: e.latlng.lat, lng: e.latlng.lng }),
    moveend: () => {
      const c = map.getCenter();
      onCenter({ lat: c.lat, lng: c.lng });
    },
  });
  return null;
}

export default function PinMap({
  area,
  center,
  pin,
  onPick,
  onCenter,
}: {
  area: EventArea;
  center: LatLng;
  pin: LatLng | null;
  onPick: (p: LatLng) => void;
  onCenter: (p: LatLng) => void;
}) {
  const bounds: [[number, number], [number, number]] = [
    [area.minLat, area.minLng],
    [area.maxLat, area.maxLng],
  ];
  return (
    <MapContainer
      center={pin ?? center}
      zoom={14}
      minZoom={12}
      maxBounds={bounds}
      maxBoundsViscosity={1}
      className="h-72 w-full rounded-lg border"
      keyboard
    >
      <TileLayer
        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
      />
      <Events onPick={onPick} onCenter={onCenter} />
      {pin && <CircleMarker center={pin} radius={10} pathOptions={{ color: "#005035", fillOpacity: 0.6 }} />}
    </MapContainer>
  );
}
